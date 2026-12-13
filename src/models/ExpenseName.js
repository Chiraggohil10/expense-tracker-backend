const mongoose = require('mongoose');

const expenseNameSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Expense name is required'],
      trim: true,
      maxlength: [80, 'Expense name cannot exceed 80 characters'],
    },
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

expenseNameSchema.index({ businessId: 1, name: 1 });

module.exports = mongoose.model('ExpenseName', expenseNameSchema);
