const mongoose = require('mongoose');
const { randomUUID } = require('crypto');

// Central mapping: issueCategory → department
const departmentMapping = {
  // Public Works
  'Pothole': 'Public Works Department',
  'Road Damage': 'Public Works Department',
  'Bridge Damage': 'Public Works Department',

  // Electrical
  'Streetlight': 'Electrical Department',
  'Traffic Signal': 'Electrical Department',
  'Power Outage': 'Electrical Department',

  // Sanitation
  'Garbage': 'Sanitation Department',
  'Sewage': 'Sanitation Department',
  'Overflowing Trash Bin': 'Sanitation Department',

  // Water Supply
  'Water Leakage': 'Water Supply Department',
  'Pipeline Burst': 'Water Supply Department',
  'Contaminated Water': 'Water Supply Department',

  // Environment
  'Air Pollution': 'Environment Department',
  'Water Pollution': 'Environment Department',
  'Noise Pollution': 'Environment Department',
  'Deforestation': 'Environment Department',
  'Wildlife Disturbance': 'Environment Department',
  'Illegal Dumping': 'Environment Department',

  // Other
  'Other': 'General Admin'
};

// Generate enums dynamically
const issueCategories = Object.keys(departmentMapping);
const departments = Array.from(new Set(Object.values(departmentMapping)));

const complaintSchema = new mongoose.Schema({
  complaintNumber: { type: String, unique: true, default: () => `CMP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}` },
  referenceId: { type: String, unique: true, sparse: true, default: () => `REF-${Date.now()}-${Math.floor(10000 + Math.random() * 90000)}-${randomUUID().slice(0,6)}` },

  // Reporter details
  reporterName: { type: String, required: true },
  reporterPhone: { type: String, required: true, match: /^\d{10}$/ },
  reporterAadhar: { type: String, match: /^\d{12}$/ }, // optional
  isPhoneVerifiedToComplaint: { type: Boolean, default: false },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  // Issue details
  issueTitle: { type: String, required: true },
  issueCategory: { type: String, enum: issueCategories, required: true },
  priorityLevel: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Low' },
  location: { type: String, required: true },
  description: String,
  imageUrl: [String], // Array of image URLs
  videoUrl: [String], // Array of video URLs
  audioUrl: [String], // Array of audio URLs
  department: { type: String, enum: departments }, // auto-assigned below

  // Workflow
  status: { type: String, enum: ['Submitted', 'In Progress', 'Resolved', 'Closed'], default: 'Submitted' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },

  note: {
    type: String,
  },

  // Timestamps
  submittedAt: { type: Date, default: Date.now },
  resolvedAt: Date,
  note: {type: String}
});

// Pre-validate hook to auto-assign department
complaintSchema.pre('validate', function(next) {
  if (this.issueCategory && !this.department) {
    this.department = departmentMapping[this.issueCategory] || 'General Admin';
  }
  next();
});

// Indexes for fast lookups
complaintSchema.index({ department: 1 });
complaintSchema.index({ reporterPhone: 1 });
complaintSchema.index({ user: 1 });
complaintSchema.index({ referenceId: 1 });

module.exports = mongoose.model('Complaint', complaintSchema);
