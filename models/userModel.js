const mongoose = require('mongoose');
const complaintModel = require('./complaintModel');

const userSchema = new mongoose.Schema({
    fullName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    aadharNumber: {
        type: String,
        required: true,
        unique: true,
        match: /^\d{12}$/ // 12-digit Aadhaar
    },
    phone: {
        type: String,
        required: true,
        unique: true,
        match: /^\d{10}$/ // Indian 10-digit mobile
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
    complaints: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Complaint' }],
        default: []
    },
    mobileOTP: String, // OTP sent to phone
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
userSchema.index({ aadharNumber: 1 });
userSchema.index({ phone: 1 });

module.exports = mongoose.model('User', userSchema);
