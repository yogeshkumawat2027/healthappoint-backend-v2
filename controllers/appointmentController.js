const Appointment = require("../models/Appointment");
const User = require("../models/User");
const DoctorReview = require("../models/DoctorReview");
const { emitAppointmentUpdated } = require("../socket");

const parseTimeToMinutes = (timeStr) => {
  if (!timeStr || typeof timeStr !== "string") {
    return NaN;
  }

  const [hoursStr, minutesStr] = timeStr.split(":");
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);

  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    return NaN;
  }

  return hours * 60 + minutes;
};

const formatMinutesToTime = (totalMinutes) => {
  const hours = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, "0");
  const minutes = (totalMinutes % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}`;
};

const buildSlots = (startTime, endTime, slotDuration) => {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  const duration = Number(slotDuration);

  if (Number.isNaN(start) || Number.isNaN(end) || Number.isNaN(duration)) {
    return null;
  }

  if (start >= end || duration < 5) {
    return null;
  }

  const slots = [];
  for (let current = start; current + duration <= end; current += duration) {
    slots.push({
      startTime: formatMinutesToTime(current),
      endTime: formatMinutesToTime(current + duration),
      status: "available",
    });
  }

  return slots;
};

exports.createAppointment = async (req, res) => {
  try {
    const doctor = req.user;
    const {
      title,
      specialization,
      description,
      clinicAddress,
      date,
      startTime,
      endTime,
      slotDuration,
      consultFees,
    } = req.body;

    if (
      !title ||
      !specialization ||
      !description ||
      !clinicAddress ||
      !date ||
      !startTime ||
      !endTime ||
      !slotDuration ||
      consultFees === undefined
    ) {
      return res.status(400).json({ message: "All appointment fields are required" });
    }

    const slots = buildSlots(startTime, endTime, slotDuration);
    if (!slots || slots.length === 0) {
      return res.status(400).json({ message: "Invalid time range or slotDuration" });
    }

    const appointment = await Appointment.create({
      doctor: doctor._id,
      doctorName: doctor.name,
      doctorImageUrl: doctor.imageUrl || "",
      title: title.trim(),
      specialization: specialization.trim(),
      description: description.trim(),
      clinicAddress: clinicAddress.trim(),
      date: new Date(date),
      startTime,
      endTime,
      slotDuration: Number(slotDuration),
      consultFees: Number(consultFees),
      slots,
      bookings: [],
    });

    emitAppointmentUpdated(appointment._id.toString());

    return res.status(201).json({ message: "Appointment created successfully", appointment });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.getDoctorAppointments = async (req, res) => {
  try {
    const { date } = req.query;
    const query = { doctor: req.user._id };

    if (date) {
      const start = new Date(date);
      if (!Number.isNaN(start.getTime())) {
        const end = new Date(start);
        end.setDate(end.getDate() + 1);
        query.date = { $gte: start, $lt: end };
      }
    }

    const appointments = await Appointment.find(query).sort({ date: 1, startTime: 1, createdAt: -1 });
    return res.status(200).json({ appointments });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.getAvailableAppointments = async (req, res) => {
  try {
    const { search = "", date = "", specialization = "" } = req.query;
    const query = {
      "slots.status": "available",
    };

    if (date) {
      const start = new Date(date);
      if (!Number.isNaN(start.getTime())) {
        const end = new Date(start);
        end.setDate(end.getDate() + 1);
        query.date = { $gte: start, $lt: end };
      }
    }

    if (specialization) {
      query.specialization = { $regex: `^${specialization}$`, $options: "i" };
    }

    if (search) {
      query.$or = [
        { doctorName: { $regex: search, $options: "i" } },
        { title: { $regex: search, $options: "i" } },
        { specialization: { $regex: search, $options: "i" } },
      ];
    }

    const appointments = await Appointment.find(query).sort({ date: 1, startTime: 1 }).lean();
    const doctorIds = [...new Set(appointments.map((item) => item.doctor?.toString()).filter(Boolean))];

    const doctors = await User.find({ _id: { $in: doctorIds } })
      .select("_id rating ratingCount")
      .lean();
    const doctorMap = new Map(doctors.map((doctor) => [doctor._id.toString(), doctor]));

    const reviews = await DoctorReview.find({ doctor: { $in: doctorIds } })
      .sort({ createdAt: -1 })
      .select("doctor rating review patientName createdAt")
      .lean();

    const reviewMap = new Map();
    for (const review of reviews) {
      const doctorId = review.doctor.toString();
      if (!reviewMap.has(doctorId)) {
        reviewMap.set(doctorId, []);
      }

      const doctorReviews = reviewMap.get(doctorId);
      if (doctorReviews.length < 3) {
        doctorReviews.push(review);
      }
    }

    const enrichedAppointments = appointments.map((appointment) => {
      const doctorId = appointment.doctor?.toString();
      const doctorData = doctorMap.get(doctorId || "");
      return {
        ...appointment,
        doctorRating: doctorData?.rating ?? 3.5,
        doctorRatingCount: doctorData?.ratingCount ?? 0,
        doctorReviews: reviewMap.get(doctorId || "") || [],
      };
    });

    return res.status(200).json({ appointments: enrichedAppointments });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.getAppointmentDetailsForPatient = async (req, res) => {
  try {
    const { appointmentId } = req.params;
    const appointment = await Appointment.findById(appointmentId).lean();

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const doctor = await User.findById(appointment.doctor).select("rating ratingCount").lean();
    const doctorReviews = await DoctorReview.find({ doctor: appointment.doctor })
      .sort({ createdAt: -1 })
      .limit(5)
      .select("rating review patientName createdAt")
      .lean();

    const enrichedAppointment = {
      ...appointment,
      doctorRating: doctor?.rating ?? 3.5,
      doctorRatingCount: doctor?.ratingCount ?? 0,
      doctorReviews,
    };

    return res.status(200).json({ appointment: enrichedAppointment });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.bookAppointment = async (req, res) => {
  try {
    const { appointmentId } = req.params;
    const { patientName, patientAge, patientMobile, slotStartTime } = req.body;

    if (!patientName || patientAge === undefined || !patientMobile || !slotStartTime) {
      return res.status(400).json({ message: "patientName, patientAge, patientMobile and slotStartTime are required" });
    }

    const existingAppointment = await Appointment.findById(appointmentId).select("slots");
    if (!existingAppointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const slot = existingAppointment.slots.find((item) => item.startTime === slotStartTime);
    if (!slot) {
      return res.status(409).json({ message: "Selected slot is not available" });
    }

    const appointment = await Appointment.findOneAndUpdate(
      {
        _id: appointmentId,
        slots: {
          $elemMatch: {
            startTime: slotStartTime,
            status: "available",
          },
        },
      },
      {
        $set: {
          "slots.$[targetSlot].status": "booked",
        },
        $push: {
          bookings: {
            slotStartTime: slot.startTime,
            slotEndTime: slot.endTime,
            patientName: patientName.trim(),
            patientAge: Number(patientAge),
            patientMobile: patientMobile.trim(),
            patientUser: req.user._id,
            status: "booked",
          },
        },
      },
      {
        new: true,
        arrayFilters: [{ "targetSlot.startTime": slotStartTime }],
      }
    );

    if (!appointment) {
      return res.status(409).json({ message: "Selected slot is not available" });
    }

    emitAppointmentUpdated(appointment._id.toString());
    return res.status(201).json({ message: "Appointment booked successfully", appointment });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.getPatientBookings = async (req, res) => {
  try {
    const appointments = await Appointment.find({ "bookings.patientUser": req.user._id }).sort({ date: 1, startTime: 1 });

    const myBookings = appointments.flatMap((appointment) =>
      appointment.bookings
        .filter((booking) => booking.patientUser.toString() === req.user._id.toString())
        .map((booking) => ({
          appointmentId: appointment._id,
          bookingId: booking._id,
          doctorName: appointment.doctorName,
          doctorImageUrl: appointment.doctorImageUrl,
          title: appointment.title,
          specialization: appointment.specialization,
          clinicAddress: appointment.clinicAddress,
          date: appointment.date,
          slotStartTime: booking.slotStartTime,
          slotEndTime: booking.slotEndTime,
          status: booking.status,
          reviewed: booking.reviewed,
          consultFees: appointment.consultFees,
        }))
    );

    return res.status(200).json({ bookings: myBookings });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.getPatientNotifications = async (req, res) => {
  try {
    const appointments = await Appointment.find({
      bookings: {
        $elemMatch: {
          patientUser: req.user._id,
          status: "done",
        },
      },
    }).sort({ updatedAt: -1, date: -1 });

    const notifications = appointments.flatMap((appointment) =>
      appointment.bookings
        .filter(
          (booking) =>
            booking.patientUser.toString() === req.user._id.toString() && booking.status === "done"
        )
        .map((booking) => ({
          notificationId: `${appointment._id.toString()}-${booking._id.toString()}`,
          appointmentId: appointment._id,
          bookingId: booking._id,
          title: appointment.title,
          doctorName: appointment.doctorName,
          doctorImageUrl: appointment.doctorImageUrl,
          specialization: appointment.specialization,
          clinicAddress: appointment.clinicAddress,
          date: appointment.date,
          slotStartTime: booking.slotStartTime,
          slotEndTime: booking.slotEndTime,
          status: booking.status,
          reviewed: booking.reviewed,
          message: "Doctor ne aapka appointment complete kar diya hai. Aap rating/review de sakte hain.",
          createdAt: booking.updatedAt || booking.createdAt,
        }))
    );

    notifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.status(200).json({ notifications });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.addReviewForDoneBooking = async (req, res) => {
  try {
    const { appointmentId, bookingId } = req.params;
    const { rating, review = "" } = req.body;
    const numericRating = Number(rating);

    if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ message: "rating must be between 1 and 5" });
    }

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const booking = appointment.bookings.id(bookingId);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" });
    }

    if (booking.patientUser.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You can review only your own completed appointment" });
    }

    if (booking.status !== "done") {
      return res.status(400).json({ message: "Only done appointments can be reviewed" });
    }

    if (booking.reviewed) {
      return res.status(409).json({ message: "Review already submitted for this appointment" });
    }

    await DoctorReview.create({
      doctor: appointment.doctor,
      patient: req.user._id,
      appointment: appointment._id,
      bookingId: booking._id,
      rating: numericRating,
      review: String(review).trim(),
      patientName: booking.patientName,
    });

    booking.reviewed = true;
    await appointment.save();

    const doctor = await User.findById(appointment.doctor);
    if (doctor) {
      doctor.ratingCount = (doctor.ratingCount || 0) + 1;
      doctor.ratingSum = (doctor.ratingSum || 0) + numericRating;
      doctor.rating = Number((doctor.ratingSum / doctor.ratingCount).toFixed(1));
      await doctor.save();
    }

    emitAppointmentUpdated(appointment._id.toString());
    return res.status(201).json({ message: "Review submitted successfully" });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Review already submitted for this booking" });
    }

    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.cancelPatientBooking = async (req, res) => {
  try {
    const { appointmentId, bookingId } = req.params;
    const appointment = await Appointment.findById(appointmentId);

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    const booking = appointment.bookings.id(bookingId);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" });
    }

    if (booking.patientUser.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You can cancel only your own booking" });
    }

    if (booking.status !== "booked") {
      return res.status(400).json({ message: "Only booked appointments can be canceled" });
    }

    booking.status = "canceled";
    const slot = appointment.slots.find((item) => item.startTime === booking.slotStartTime);
    if (slot) {
      slot.status = "available";
    }

    await appointment.save();
    emitAppointmentUpdated(appointment._id.toString());
    return res.status(200).json({ message: "Booking canceled", appointment });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.markBookingDone = async (req, res) => {
  try {
    const { appointmentId, bookingId } = req.params;
    const appointment = await Appointment.findById(appointmentId);

    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }

    if (appointment.doctor.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Not authorized for this appointment" });
    }

    const booking = appointment.bookings.id(bookingId);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found" });
    }

    if (booking.status !== "booked") {
      return res.status(400).json({ message: "Only booked appointments can be marked done" });
    }

    booking.status = "done";
    await appointment.save();
    emitAppointmentUpdated(appointment._id.toString());

    return res.status(200).json({ message: "Booking marked as done", appointment });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};
