const mongoose = require("mongoose");

const doctorReviewSchema = new mongoose.Schema(
  {
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Appointment",
      required: true,
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    review: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    patientName: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true }
);

doctorReviewSchema.index({ patient: 1, bookingId: 1 }, { unique: true });

module.exports = mongoose.model("DoctorReview", doctorReviewSchema);
