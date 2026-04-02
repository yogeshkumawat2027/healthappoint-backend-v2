const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const cloudinary = require("../config/cloudinary");

const generateToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
};

exports.register = async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password || !role) {
      return res
        .status(400)
        .json({ message: "name, email, password and role are required" });
    }

    if (!["doctor", "patient"].includes(role)) {
      return res
        .status(400)
        .json({ message: "role must be doctor or patient" });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
    });

    const token = generateToken(user);

    return res.status(201).json({
      message: "User registered successfully",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileCompleted: user.profileCompleted,
        imageUrl: user.imageUrl,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "email and password are required" });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = generateToken(user);

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileCompleted: user.profileCompleted,
        imageUrl: user.imageUrl,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.getMe = async (req, res) => {
  try {
    const user = req.user;

    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileCompleted: user.profileCompleted,
        imageUrl: user.imageUrl,
        mobileNumber: user.mobileNumber,
        specialization: user.specialization,
        yearsOfExperience: user.yearsOfExperience,
        bio: user.bio,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};

exports.completeProfile = async (req, res) => {
  try {
    const user = req.user;
    const { name, mobileNumber, specialization, yearsOfExperience, bio } = req.body;
    const normalizedName = (name || "").trim();
    const normalizedMobile = (mobileNumber || "").trim();

    if (!normalizedName || !normalizedMobile) {
      return res.status(400).json({ message: "name and mobileNumber are required" });
    }

    user.name = normalizedName;
    user.mobileNumber = normalizedMobile;

    if (user.role === "doctor") {
      const normalizedSpecialization = (specialization || "").trim();
      const normalizedBio = (bio || "").trim();
      const parsedYears = Number(yearsOfExperience);
      const yearsMissing = yearsOfExperience === undefined || yearsOfExperience === null || yearsOfExperience === "";

      if (
        !normalizedSpecialization ||
        yearsMissing ||
        Number.isNaN(parsedYears) ||
        parsedYears < 0 ||
        !normalizedBio
      ) {
        return res.status(400).json({
          message: "specialization, yearsOfExperience and bio are required for doctor",
        });
      }

      user.specialization = normalizedSpecialization;
      user.yearsOfExperience = parsedYears;
      user.bio = normalizedBio;
    }

    if (user.role === "patient") {
      user.specialization = "";
      user.yearsOfExperience = 0;
      user.bio = "";
    }

    if (req.file) {
      if (user.imagePublicId) {
        await cloudinary.uploader.destroy(user.imagePublicId);
      }

      let uploadedImage;
      try {
        uploadedImage = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder: "healthappoint/profiles" },
            (error, result) => {
              if (error) {
                reject(error);
                return;
              }

              resolve(result);
            }
          );

          stream.end(req.file.buffer);
        });
      } catch (uploadError) {
        return res
          .status(502)
          .json({ message: "Image upload failed", error: uploadError.message });
      }

      user.imageUrl = uploadedImage.secure_url;
      user.imagePublicId = uploadedImage.public_id;
    }

    user.profileCompleted = true;
    await user.save();

    return res.status(200).json({
      message: "Profile updated successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileCompleted: user.profileCompleted,
        imageUrl: user.imageUrl,
        mobileNumber: user.mobileNumber,
        specialization: user.specialization,
        yearsOfExperience: user.yearsOfExperience,
        bio: user.bio,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Server error", error: error.message });
  }
};
