const mongoose = require('mongoose');
const toJSON = require('./toJSON');
const { MAX_FLOOR, SPACE_NUMBER } = require('./parkingRules');

const historySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    email: String,
    number: String,
    floor: Number,
    startTime: { type: Date, required: true },
    endTime: Date,
    hours: Number,
    totalPrice: Number,
    paidAt: Date,
    paymentDue: Boolean,
  },
  { _id: true }
);

const occupiedBySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    email: String,
    rate: Number,
    slot: Number,
    since: { type: Date, default: Date.now },
  },
  { _id: false }
);

const parkingSpaceSchema = new mongoose.Schema(
  {
    number: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
      uppercase: true,
      match: SPACE_NUMBER,
    },
    floor: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_FLOOR,
      validate: Number.isInteger,
      default: 1,
    },
    pricePerHour: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    capacity: {
      type: Number,
      default: 1,
      min: 1,
      max: 20,
      validate: Number.isInteger,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    tags: [{ type: String, lowercase: true, trim: true }],
    occupiedBy: {
      type: occupiedBySchema,
      default: null,
    },
    history: [historySchema],
  },
  {
    timestamps: true,
    toJSON,
  }
);

parkingSpaceSchema.index({ number: 1, floor: 1 }, { unique: true });
parkingSpaceSchema.index({ tags: 1 });
parkingSpaceSchema.index({ isAvailable: 1 });
parkingSpaceSchema.index({ 'occupiedBy.userId': 1 });
parkingSpaceSchema.index({ 'history.userId': 1 });

// Один слот лимита водителя может принадлежать только одной активной брони.
parkingSpaceSchema.index({ 'occupiedBy.userId': 1, 'occupiedBy.slot': 1 }, {
  unique: true,
  partialFilterExpression: { 'occupiedBy.slot': { $type: 'number' } },
});

module.exports = mongoose.model('ParkingSpace', parkingSpaceSchema);
