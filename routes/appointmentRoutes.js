const express = require("express");
const {
  createAppointment,
  getDoctorAppointments,
  getAvailableAppointments,
  getAppointmentDetailsForPatient,
  bookAppointment,
  getPatientBookings,
  getPatientNotifications,
  addReviewForDoneBooking,
  cancelPatientBooking,
  markBookingDone,
} = require("../controllers/appointmentController");
const { protect, authorizeRoles } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);

router.post("/", authorizeRoles("doctor"), createAppointment);
router.get("/doctor/my", authorizeRoles("doctor"), getDoctorAppointments);
router.get("/", authorizeRoles("patient"), getAvailableAppointments);
router.get("/patient/my", authorizeRoles("patient"), getPatientBookings);
router.get("/patient/notifications", authorizeRoles("patient"), getPatientNotifications);
router.get("/:appointmentId", authorizeRoles("patient"), getAppointmentDetailsForPatient);
router.post("/:appointmentId/book", authorizeRoles("patient"), bookAppointment);
router.post("/:appointmentId/bookings/:bookingId/review", authorizeRoles("patient"), addReviewForDoneBooking);
router.patch("/:appointmentId/bookings/:bookingId/cancel", authorizeRoles("patient"), cancelPatientBooking);
router.patch("/:appointmentId/bookings/:bookingId/done", authorizeRoles("doctor"), markBookingDone);

module.exports = router;
