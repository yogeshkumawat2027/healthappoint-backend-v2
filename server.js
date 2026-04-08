const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const dotenv = require("dotenv");
const http = require("http");
const { Server } = require("socket.io");

dotenv.config();

const authRoutes = require("./routes/authRoutes");
const appointmentRoutes = require("./routes/appointmentRoutes");
const { setIO } = require("./socket");

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const server = http.createServer(app);
const io = new Server(server, {
	cors: {
		origin: "*",
		methods: ["GET", "POST", "PATCH"],
	},
});

setIO(io);

io.on("connection", (socket) => {
	socket.on("disconnect", () => {});
});

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
	res.status(200).json({ message: "Backend is running" });
});

app.use("/api/auth", authRoutes);
app.use("/api/appointments", appointmentRoutes);

const connectDB = async () => {
	try {
		await mongoose.connect(process.env.MONGODB_URI);
		console.log("MongoDB connected successfully");
	} catch (error) {
		console.error("MongoDB connection error:", error.message);
		process.exit(1);
	}
};

const startServer = async () => {
	await connectDB();

	server.listen(PORT, "0.0.0.0", () => {
		console.log(`Server running on port ${PORT}`);
	});
};

startServer();
