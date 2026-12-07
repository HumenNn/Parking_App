const mongoose = require('mongoose');
const { MAX_FLOOR } = require('./parkingRules');

const message = new mongoose.Schema({
  key: { type: String, required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, required: true },
  role: { type: String, enum: ['driver', 'dispatcher'], required: true },
  text: { type: String, required: true, maxlength: 500 },
  at: { type: Date, required: true },
}, { _id: false });

const schema = new mongoose.Schema({
  floor: { type: Number, required: true, min: 1, max: MAX_FLOOR, validate: Number.isInteger },
  owner: { type: mongoose.Schema.Types.ObjectId, required: true },
  key: { type: String, required: true },
  category: { type: String, enum: ['blocked', 'occupied', 'equipment', 'other'], required: true },
  location: { type: String, required: true, maxlength: 60 },
  messages: [message],
  resolvedAt: Date,
}, { timestamps: true });

schema.index({ owner: 1, key: 1 }, { unique: true });
schema.index({ floor: 1, owner: 1, updatedAt: -1 });
schema.index({ floor: 1, resolvedAt: 1, updatedAt: -1 });
module.exports = mongoose.model('FloorReport', schema);
