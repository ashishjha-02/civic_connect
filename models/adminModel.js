const mongoose = require('mongoose');

const adminSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 50
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        match: /@civica\.gov\.in$/ // Govt. domain
    },
    password: {
        type: String,
        required: true,
        minlength: 6
    },
    phone: {
        type: String,
        required: true,
        match: /^\d{10}$/ // 10-digit Indian phone
    },
    dob: {
        type: Date,
        required: true
    },
    gender: {
        type: String,
        required: true,
        enum: ['male', 'female', 'other']
    },
    employeeId: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        match: /^CIVICA\d{5}$/ // Govt. employee ID format
    },
    aadhar: {
        type: String,
        required: true,
        match: /^\d{12}$/ // 12-digit Aadhaar
    },
    role: {
        type: String,
        enum: ['superadmin', 'department-admin'],
        default: 'department-admin'
    },
    department: {
        type: String,
        enum: ['Pothole', 'Streetlight', 'Sewage', 'General'],
        default: 'General'
    },
    mobileOTP: String,
    isVerified: {
        type: Boolean,
        default: false
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

// Indexing for fast lookup
adminSchema.index({ email: 1 });
adminSchema.index({ employeeId: 1 });

// Hide password in responses
adminSchema.methods.toJSON = function() {
    const admin = this.toObject();
    delete admin.password;
    return admin;
};

module.exports = mongoose.model('Admin', adminSchema);
