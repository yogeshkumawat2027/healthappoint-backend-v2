let ioInstance = null;

const setIO = (io) => {
  ioInstance = io;
};

const getIO = () => ioInstance;

const emitAppointmentUpdated = (appointmentId) => {
  if (!ioInstance) {
    return;
  }

  ioInstance.emit("appointments:updated", { appointmentId });
};

module.exports = {
  setIO,
  getIO,
  emitAppointmentUpdated,
};
