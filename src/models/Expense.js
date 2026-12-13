const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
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
    expenseNameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExpenseName',
      required: true,
    },
    expenseName: {
      type: String,
      required: true,
      trim: true,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

expenseSchema.index({ businessId: 1, createdAt: -1, _id: -1 });
expenseSchema.index({ addedBy: 1, createdAt: -1, _id: -1 });
expenseSchema.index({ expenseNameId: 1 });
expenseSchema.index({ createdAt: -1, _id: -1 });

module.exports = mongoose.model('Expense', expenseSchema);
