const mongoose = require("mongoose");

const aadharSchema = new mongoose.Schema({
	fullName: {
		type: String,
		required: true,
		trim: true,
		maxlength: 100,
	},
	aadharNumber: {
		type: String,
		required: true,
		unique: true,
		match: /^\d{12}$/, // 12-digit Aadhaar
	},
	phone: {
		type: String,
		required: true,
		unique: true,
		match: /^\d{10}$/, // Indian 10-digit mobile
	},
	dob: {
		type: Date,
		required: true,
	},
	gender: {
		type: String,
		required: true,
		enum: ["male", "female", "other"],
	},
	address: {
		type: String,
		required: true, // Add this line
		trim: true,
		maxlength: 200,
	},
	photo: {
		type: String,
		required: true, // Add this line
		trim: true,
	},
});

module.exports = mongoose.model("Aadhar", aadharSchema);
