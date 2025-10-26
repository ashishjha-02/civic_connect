const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const { randomUUID } = require("crypto");
const multer = require("multer");

const User = require("./models/userModel");
const Complaint = require("./models/complaintModel");
const Admin = require("./models/adminModel");
const Aadhar = require("./models/aadharModel");
const path = require("path");

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(cookieParser());
app.use((req, res, next) => {
	res.header("Access-Control-Allow-Origin", "*"); // Or specify your frontend URL
	res.header(
		"Access-Control-Allow-Headers",
		"Origin, X-Requested-With, Content-Type, Accept"
	);
	next();
});
app.set("view engine", "ejs");

const PORT = 3000;
const JWT_SECRET = "Adam@1project_secret";

mongoose
	.connect(
		"mongodb+srv://ashishjha02092005_db_user:2Tpay8zo5uNLlS2K@civicconnect.gnxc7gq.mongodb.net/?retryWrites=true&w=majority&appName=CivicConnect"
	)
	.then(() => console.log("✅ Connected to database"))
	.catch((err) => console.error("❌ Database connection error:", err));

/** =======================
 * JWT Middleware
 * ======================= */
const authenticate = (role) => async (req, res, next) => {
	try {
		const token = req.cookies.token;
		if (!token) return res.redirect("/login");

		const decoded = jwt.verify(token, JWT_SECRET);
		const Model = role === "user" ? User : Admin;
		const key = role === "user" ? "userId" : "adminId";

		const entity = await Model.findById(decoded[key]);
		if (!entity || !entity.isVerified) {
			res.clearCookie("token");
			return res.redirect("/login");
		}

		req[role] = entity;
		next();
	} catch (error) {
		res.clearCookie("token");
		res.redirect("/login");
	}
};

/** =======================
 * Basic Routes
 * ======================= */
app.get("/login", (req, res) => res.render("login"));
app.get("/", (req, res) => res.render("home"));
app.get("/register", (req, res) => res.render("register"));
app.get("/report-issue", (req, res) => res.render("report-issue"));
app.get("/user-stats", (req, res) => res.render("user-stats"));
app.get("/admin-login", (req, res) => res.render("admin-login"));

/** =======================
 * User Dashboard Routes
 * ======================= */
const userRoutes = [
	"/user-dashboard",
	"/my-issue",
	"/user-report-issue",
	"/user-stats",
];

userRoutes.forEach((route) => {
	app.get(route, authenticate("user"), async (req, res) => {
		try {
			const aadharData = await Aadhar.findOne({
				aadharNumber: req.user.aadharNumber,
			});

			// Determine active page name from route
			const activePage = route.slice(1); // removes leading "/"

			res.render(activePage, {
				user: req.user,
				aadharData,
				activePage, // ✅ Pass to EJS
			});
		} catch (err) {
			console.error("Dashboard fetch error:", err);
			res.status(500).send("Internal server error");
		}
	});
});

/** =======================
 * Admin Dashboard
 * ======================= */
app.get("/admin-dashboard", authenticate("admin"), (req, res) => {
	res.render("admin-dashboard", { admin: req.admin });
});

/** =======================
 * User Registration & Login
 * ======================= */
app.post("/register-user", async (req, res) => {
	try {
		const { fullName, aadharNumber, phone, dob, gender } = req.body;

		if (!(await Aadhar.findOne({ aadharNumber })))
			return res.status(400).json({ message: "Aadhar not found in DB" });

		if (await User.findOne({ $or: [{ aadharNumber }, { phone }] }))
			return res
				.status(400)
				.json({ message: "User already exists with this Aadhaar or phone" });

		const otp = Math.floor(100000 + Math.random() * 900000).toString();
		const newUser = new User({
			fullName,
			aadharNumber,
			phone,
			dob,
			gender,
			mobileOTP: otp,
			isVerified: false,
		});
		await newUser.save();

		console.log(`📲 Registration OTP for ${phone}: ${otp}`);
		res.status(201).json({
			message: "User registered successfully. OTP sent.",
			userId: newUser._id,
			otp: otp, // ✅ OTP frontend ke liye pass ho raha
		});
	} catch (err) {
		console.error("User registration error:", err);
		res.status(500).json({ message: "Internal server error" });
	}
});

app.post("/verify-otp", async (req, res) => {
	try {
		const { userId, otp } = req.body;
		const user = await User.findById(userId);

		if (!user || user.mobileOTP !== otp)
			return res
				.status(400)
				.json({ message: !user ? "User not found" : "Invalid OTP" });

		user.isVerified = true;
		user.mobileOTP = undefined;
		await user.save();

		// ✅ Re-link guest complaints (user: null but same reporterPhone)
		const guestComplaints = await Complaint.find({
			user: null,
			reporterPhone: user.phone,
		});

		if (guestComplaints.length > 0) {
			await Complaint.updateMany(
				{ _id: { $in: guestComplaints.map((c) => c._id) } },
				{
					$set: {
						user: user._id,
						reporterName: user.fullName,
						reporterAadhar: user.aadharNumber,
					},
				}
			);

			user.complaints.push(...guestComplaints.map((c) => c._id));
			await user.save();
		}

		const token = jwt.sign({ userId: user._id, role: "user" }, JWT_SECRET, {
			expiresIn: "1h",
		});
		res.cookie("token", token, { httpOnly: true });

		res.json({
			message: "OTP verified successfully",
			redirectTo: "/user-dashboard",
			linkedGuestComplaints: guestComplaints.length, // optional info
		});
	} catch (err) {
		console.error("OTP verification error:", err);
		res.status(500).json({ message: "Internal server error" });
	}
});

app.post("/login-user", async (req, res) => {
	try {
		const { aadharNumber, mobileNumber } = req.body;
		if (!aadharNumber && !mobileNumber)
			return res
				.status(400)
				.json({ message: "Please provide Aadhaar or Mobile number" });

		let user;
		if (aadharNumber) {
			if (!(await Aadhar.findOne({ aadharNumber })))
				return res.status(400).json({ message: "Aadhar not found in DB" });
			user = await User.findOne({ aadharNumber });
		} else {
			user = await User.findOne({ phone: mobileNumber });
		}

		if (!user) return res.status(400).json({ message: "User not found" });

		const otp = Math.floor(100000 + Math.random() * 900000).toString();
		user.mobileOTP = otp;
		await user.save();

		console.log(`📲 Login OTP for ${user.phone}: ${otp}`);
		res.json({
			message: "OTP sent to your registered phone number.",
			userId: user._id,
			otp: otp, // ✅ OTP frontend ke liye
		});
	} catch (err) {
		console.error("User login error:", err);
		res.status(500).json({ message: "Internal server error" });
	}
});

app.post("/verify-login-otp", async (req, res) => {
	try {
		const { userId, otp } = req.body;
		const user = await User.findById(userId);

		if (!user || user.mobileOTP !== otp)
			return res
				.status(400)
				.json({ message: !user ? "User not found" : "Invalid OTP" });

		user.mobileOTP = undefined;
		await user.save();

		const token = jwt.sign({ userId: user._id, role: "user" }, JWT_SECRET, {
			expiresIn: "1h",
		});
		res.cookie("token", token, { httpOnly: true });
		res.json({
			message: "OTP verified successfully",
			redirectTo: "/user-dashboard",
			otp: otp, // optional, demo purpose
		});
	} catch (err) {
		console.error("Verify login OTP error:", err);
		res.status(500).json({ message: "Internal server error" });
	}
});

/** =======================
 * Admin Registration & Login
 * ======================= */
app.post("/admin/register", async (req, res) => {
	try {
		const { name, email, password, phone, dob, gender, aadhar } = req.body;

		if (!email.endsWith("@civica.gov.in"))
			return res
				.status(400)
				.json({ message: "Email must be from @civica.gov.in domain" });

		if (await Admin.findOne({ $or: [{ email }, { phone }] }))
			return res.status(400).json({ message: "Admin already exists" });

		const hashedPassword = await bcrypt.hash(password, 10);
		const otp = Math.floor(100000 + Math.random() * 900000).toString();
		const newAdmin = new Admin({
			name,
			email,
			password: hashedPassword,
			phone,
			dob,
			gender,
			aadhar,
			employeeId: `CIVICA${Math.floor(10000 + Math.random() * 90000)}`,
			mobileOTP: otp,
			isVerified: false,
		});

		await newAdmin.save();
		console.log(`📲 Admin Registration OTP for ${email}: ${otp}`);
		res.status(201).json({
			message: "Admin registered. OTP sent.",
			adminId: newAdmin._id,
			otp: otp, // ✅ frontend ke liye
		});
	} catch (err) {
		console.error("Admin registration error:", err);
		res.status(500).json({ message: "Internal server error" });
	}
});

app.post("/admin/verify-otp", async (req, res) => {
	try {
		const { adminId, otp } = req.body;
		const admin = await Admin.findById(adminId);

		if (!admin || admin.mobileOTP !== otp)
			return res
				.status(400)
				.json({ message: !admin ? "Admin not found" : "Invalid OTP" });

		admin.isVerified = true;
		admin.mobileOTP = undefined;
		await admin.save();
		res.json({ message: "Admin verified successfully. You can now login." });
	} catch (err) {
		console.error("Admin OTP verification error:", err);
		res.status(500).json({ message: "Internal server error" });
	}
});

app.post("/admin/login", async (req, res) => {
	try {
		const { email, password } = req.body;
		const admin = await Admin.findOne({ email });

		if (
			!admin ||
			!admin.isVerified ||
			!(await bcrypt.compare(password, admin.password))
		)
			return res.render("admin-login", {
				message: !admin
					? "Admin not found"
					: !admin.isVerified
					? "Please verify your account first"
					: "Invalid password",
			});

		const token = jwt.sign(
			{ adminId: admin._id, email: admin.email, role: "admin" },
			JWT_SECRET,
			{ expiresIn: "1h" }
		);
		res.cookie("token", token, { httpOnly: true });
		res.redirect("/admin-dashboard");
	} catch (err) {
		console.error("Admin login error:", err);
		res.render("admin-login", { message: "Internal server error" });
	}
});

/** =======================
 * Complaint Flow
 * ======================= */
const departmentMapping = {
	Pothole: "Public Works Department",
	"Road Damage": "Public Works Department",
	"Bridge Damage": "Public Works Department",
	"Water Leakage": "Water Supply Department",
	"Pipeline Burst": "Water Supply Department",
	"Contaminated Water": "Water Supply Department",
	Streetlight: "Electrical Department",
	"Traffic Signal": "Electrical Department",
	"Power Outage": "Electrical Department",
	Garbage: "Sanitation Department",
	Sewage: "Sanitation Department",
	"Overflowing Trash Bin": "Sanitation Department",
	"Air Pollution": "Environment Department",
	"Water Pollution": "Environment Department",
	"Noise Pollution": "Environment Department",
	Deforestation: "Environment Department",
	"Wildlife Disturbance": "Environment Department",
	"Illegal Dumping": "Environment Department",
	Other: "General Admin",
};

// Book issue (send OTP)
app.post("/book-issue", async (req, res) => {
	try {
		const { reporterName, reporterPhone } = req.body;
		if (!reporterName || !reporterPhone || reporterPhone.length !== 10)
			return res.status(400).json({ message: "Invalid input" });

		const user = await User.findOne({ phone: reporterPhone });

		if (user) {
			// Registered user OTP
			const otp = Math.floor(100000 + Math.random() * 900000).toString();
			user.mobileOTP = otp;
			await user.save();

			console.log(`📲 OTP for registered user ${reporterPhone}: ${otp}`);
			return res.json({
				message: "OTP sent",
				userType: "registered",
				userId: user._id,
				requiresOTP: true,
				otp,
			});
		}

		// Guest user OTP
		const otp = Math.floor(100000 + Math.random() * 900000).toString();
		global.tempOTPs = global.tempOTPs || {};
		global.tempOTPs[reporterPhone] = {
			otp,
			reporterName,
			timestamp: Date.now(),
			complaints: [],
			verified: false, // initially not verified
			otp,
		};

		console.log(`📲 OTP for guest user ${reporterPhone}: ${otp}`);
		return res.json({
			message: "OTP sent",
			userType: "guest",
			requiresOTP: true,
			otp,
		});
	} catch (err) {
		console.error("Book issue error:", err);
		return res.status(500).json({ message: "Internal server error" });
	}
});

// Verify OTP
app.post("/issue-verify-otp", async (req, res) => {
	try {
		const { otp, userType, userId, reporterPhone } = req.body;
		if (!otp || !userType)
			return res.status(400).json({ message: "OTP and userType required" });

		if (userType === "registered") {
			if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
				return res.status(400).json({ message: "Invalid User ID" });
			}
			const user = await User.findById(userId);
			if (!user || user.mobileOTP !== otp)
				return res
					.status(400)
					.json({ message: !user ? "User not found" : "Invalid OTP" });

			user.isVerified = true;
			user.mobileOTP = null;
			await user.save();

			return res.json({
				message: "Verified",
				userType,
				userId: user._id,
				verified: true,
			});
		}

		// Guest OTP verification
		global.tempOTPs = global.tempOTPs || {};
		const temp = global.tempOTPs[reporterPhone];
		if (!temp || temp.otp !== otp)
			return res.status(400).json({ message: "Invalid OTP" });
		if (Date.now() - temp.timestamp > 5 * 60 * 1000)
			return res.status(400).json({ message: "OTP expired" });

		temp.verified = true; // mark guest as verified
		return res.json({
			message: "Verified",
			userType: "guest",
			reporterName: temp.reporterName,
			verified: true,
		});
	} catch (err) {
		console.error("OTP verification error:", err);
		return res.status(500).json({ message: "Verification failed" });
	}
});

// Multer setup
const storage = multer.diskStorage({
	destination: function (req, file, cb) {
		cb(null, "./uploads");
	},
	filename: function (req, file, cb) {
		cb(null, `${Date.now()}-${file.originalname}`);
	},
});

const upload = multer({
	storage,
	fileFilter: (req, file, cb) => {
		const allowedTypes = [
			"image/jpeg",
			"image/jpg",
			"image/png",
			"image/gif",
			"image/webp",
			"video/mp4",
			"video/webm",
			"video/quicktime",
			"audio/mpeg",
			"audio/mp3",
			"audio/wav",
			"audio/webm",
		];
		if (allowedTypes.includes(file.mimetype)) {
			cb(null, true);
		} else {
			cb(new Error("Only image, video, or audio files are allowed"));
		}
	},
	limits: {
		fileSize: 100 * 1024 * 1024, // 100 MB per file
	},
});

// Support multiple fields
const uploadFields = upload.fields([
	{ name: "issueImages", maxCount: 10 },
	{ name: "cameraImages", maxCount: 10 }, // Add camera field
	{ name: "issueVideos", maxCount: 5 },
	{ name: "cameraVideos", maxCount: 5 }, // Add camera field
	{ name: "issueAudio", maxCount: 3 },
]);

// Complaint submission endpoint
app.post("/submit-complaint", uploadFields, async (req, res) => {
	try {
		const {
			userType,
			userId,
			reporterPhone,
			issueTitle,
			issueCategory,
			location,
			description,
		} = req.body;

		if (!userType || !issueTitle || !issueCategory || !location) {
			return res.status(400).json({ message: "Missing required fields" });
		}

		const assignedDepartment =
			departmentMapping[issueCategory] || "General Admin";

		// Collect uploaded files by field
		const imageUrls = (req.files["issueImages"] || []).map(
			(file) => `${file.filename}`
		);
		const videoUrls = (req.files["issueVideos"] || []).map(
			(file) => `${file.filename}`
		);
		const audioUrls = (req.files["issueAudio"] || []).map(
			(file) => `${file.filename}`
		);

		// Complaint object
		const complaintData = {
			complaintNumber: `CMP-${Date.now()}-${Math.floor(
				1000 + Math.random() * 9000
			)}`,
			referenceId: `REF-${Date.now()}-${Math.floor(
				10000 + Math.random() * 90000
			)}-${randomUUID().slice(0, 6)}`,
			issueTitle,
			issueCategory,
			location,
			description,
			department: assignedDepartment,
			priorityLevel: "Low",
			isPhoneVerifiedToComplaint: true,
			imageUrl: imageUrls.length ? imageUrls : undefined,
			videoUrl: videoUrls.length ? videoUrls : undefined,
			audioUrl: audioUrls.length ? audioUrls : undefined,
		};

		// Registered user complaint
		if (userType === "registered") {
			if (!userId) return res.status(400).json({ message: "User ID required" });

			const user = await User.findById(userId);
			if (!user || !user.isVerified) {
				return res.status(400).json({ message: "Phone not verified" });
			}

			Object.assign(complaintData, {
				reporterName: user.fullName,
				reporterPhone: user.phone,
				reporterAadhar: user.aadharNumber,
				user: user._id,
			});

			const complaint = new Complaint(complaintData);
			await complaint.save();

			user.complaints.push(complaint._id);
			await user.save();

			return res.json({
				message: "Complaint submitted",
				complaint,
				complaintNumber: complaint.complaintNumber,
				userType,
			});
		}

		// Guest user complaint
		global.tempOTPs = global.tempOTPs || {};
		const temp = global.tempOTPs[reporterPhone];
		if (!temp || !temp.verified) {
			return res.status(400).json({ message: "Phone not verified" });
		}

		Object.assign(complaintData, {
			reporterName: temp.reporterName || "Guest",
			reporterPhone,
			user: null,
		});

		const complaint = new Complaint(complaintData);
		await complaint.save();

		temp.complaints = temp.complaints || [];
		temp.complaints.push(complaint._id);

		return res.json({
			message: "Complaint submitted as guest",
			complaintNumber: complaint.complaintNumber,
			complaint,
			userType,
		});
	} catch (err) {
		console.error("Complaint submission error:", err);
		return res
			.status(500)
			.json({ message: "Internal server error", error: err.message });
	}
});

/** =======================
 * Admin User Management
 * ======================= */
app.get("/view-users", authenticate("admin"), async (req, res) => {
	try {
		const users = await User.find().sort({ createdAt: -1 }).lean();
		res.render("view-users", { admin: req.admin, users });
	} catch (err) {
		console.error(err);
		res.status(500).send("Internal Server Error");
	}
});

app.get("/admin/users/:id", authenticate("admin"), async (req, res) => {
	try {
		const user = await User.findById(req.params.id).lean();
		if (!user) return res.status(404).json({ message: "User not found" });
		res.json(user);
	} catch (err) {
		console.error(err);
		res.status(500).json({ message: "Server Error" });
	}
});

/** =======================
 * Admin Complaint Management
 * ======================= */
app.get("/view-complaints", authenticate("admin"), async (req, res) => {
	try {
		const complaints = await Complaint.find().lean().populate("user");
		res.render("view-complaints", { complaints, admin: req.admin });
	} catch (err) {
		console.error("Error fetching complaints:", err);
		res.status(500).send("Internal Server Error");
	}
});

app.get("/admin/complaints/:id", authenticate("admin"), async (req, res) => {
	try {
		const complaint = await Complaint.findById(req.params.id).lean();
		if (!complaint)
			return res.status(404).json({ message: "Complaint not found" });
		res.json(complaint);
	} catch (err) {
		console.error(err);
		res.status(500).json({ message: "Server error" });
	}
});

app.patch("/admin/complaints/:id", authenticate("admin"), async (req, res) => {
	try {
		const { status } = req.body;
		if (!status) return res.status(400).json({ message: "Status is required" });

		const updatedComplaint = await Complaint.findByIdAndUpdate(
			req.params.id,
			{ status },
			{ new: true }
		).lean();

		if (!updatedComplaint)
			return res.status(404).json({ message: "Complaint not found" });

		res.json({
			message: `Complaint status updated to "${status}" successfully`,
			complaint: updatedComplaint,
		});
	} catch (err) {
		console.error(err);
		res.status(500).json({ message: "Server error while updating status" });
	}
});

app.get("/admin/complaints", authenticate("admin"), async (req, res) => {
	const userId = req.query.user;
	if (!userId) return res.status(400).json({ message: "User ID required" });

	try {
		const complaints = await Complaint.find({ user: userId })
			.sort({ submittedAt: -1 })
			.lean();
		res.json({ complaints });
	} catch (err) {
		console.error(err);
		res.status(500).json({ message: "Server Error" });
	}
});

/** =======================
 * Logout
 * ======================= */
app.get("/logout", (req, res) => {
	res.clearCookie("token");
	res.redirect("/login");
});

app.get("/explore-issue", async (req, res) => {
	res.render("explore-issue");
});

app.get("/contactus", async (req, res) => {
	res.render("contactus");
});

/** =======================
 * Start Server
 * ======================= */
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));


app.get('/community-impact', (req, res) => {
	res.render('community-impact');
})