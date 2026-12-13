const mongoose = require('mongoose');

const allocationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0.01, 'Allocated amount must be greater than 0'],
    },
  },
  { _id: false }
);

const incomeSchema = new mongoose.Schema(
  {
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0.01, 'Amount must be greater than 0'],
    },
    note: {
      type: String,
      trim: true,
      maxlength: [120, 'Note cannot exceed 120 characters'],
      default: 'Income',
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    allocationType: {
      type: String,
      enum: ['PENDING', 'AUTO', 'SINGLE', 'EQUAL', 'CUSTOM'],
      default: 'AUTO',
    },
    allocations: {
      type: [allocationSchema],
      default: [],
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

incomeSchema.index({ businessId: 1, createdAt: -1, _id: -1 });
incomeSchema.index({ addedBy: 1, createdAt: -1, _id: -1 });
incomeSchema.index({ 'allocations.userId': 1 });
incomeSchema.index({ createdAt: -1, _id: -1 });

module.exports = mongoose.model('Income', incomeSchema);
