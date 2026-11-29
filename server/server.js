
require("dotenv").config();

const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const connectDB = require("./config/db");

const Room = require("./models/Room");
const File = require("./models/File");

const roomRoutes = require("./routes/roomRoutes");
const fileRoutes = require("./routes/fileRoutes");

// =====================================
// APP INITIALIZATION
// =====================================

const app = express();
const server = http.createServer(app);

// =====================================
// CORS CONFIGURATION
// =====================================

const allowedOrigins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://10.32.252.146:5173",
    "https://p-sujithkumar-dev.github.io",
    ...(process.env.CLIENT_URL || "")
        .split(",")
        .map((url) => url.trim())
        .filter(Boolean),
];

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        console.log("Blocked CORS origin:", origin);
        return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// =====================================
// SOCKET.IO CONFIGURATION
// =====================================

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"],
        credentials: true,
    },
    transports: ["polling", "websocket"],
});

// =====================================
// GLOBAL ROOM STATE
// =====================================

const roomStates = new Map();

// =====================================
// ROOM CLEANUP TIMERS
// =====================================

const roomCleanupTimers = new Map();

function cancelRoomCleanup(roomId) {
    const timer = roomCleanupTimers.get(roomId);

    if (timer) {
        clearTimeout(timer);
        roomCleanupTimers.delete(roomId);

        console.log(`Room cleanup cancelled: ${roomId}`);
    }
}

function scheduleRoomCleanup(roomId) {
    cancelRoomCleanup(roomId);

    const state = roomStates.get(roomId);

    if (!state || state.devices.length > 0) return;

    console.log(`Room ${roomId} will be deleted in 10 seconds`);

    const timer = setTimeout(async () => {
        roomCleanupTimers.delete(roomId);

        const currentState = roomStates.get(roomId);

        // Devices rejoined? Don't delete.
        if (!currentState || currentState.devices.length > 0) {
            return;
        }

        currentState.closing = true;

        await deleteRoomCompletely(roomId);
    }, 10000);

    roomCleanupTimers.set(roomId, timer);
}

// =====================================
// APP SETTINGS
// =====================================

app.set("io", io);
app.set("roomStates", roomStates);

// =====================================
// DATABASE CONNECTION
// =====================================

connectDB()
    .then(() => {
        console.log("MongoDB connected successfully");
    })
    .catch((error) => {
        console.error("MongoDB connection error:", error.message);
    });

// =====================================
// API ROUTES
// =====================================

app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Syndro Server Running",
    });
});

app.use("/api/rooms", roomRoutes);
app.use("/api/files", fileRoutes);

// =====================================
// ROOM STATE HELPER
// =====================================

function getRoomState(roomId) {
    if (!roomStates.has(roomId)) {
        roomStates.set(roomId, {
            devices: [],
            hostDeviceId: null,
            removedDevices: new Set(),
            requests: new Map(),
            closing: false,
        });
    }

    return roomStates.get(roomId);
}

// =====================================
// GET DEVICE BY SOCKET
// =====================================

function getDeviceBySocket(roomId, socketId) {
    const state = roomStates.get(roomId);

    if (!state) return null;

    return state.devices.find(
        (device) => device.socketId === socketId
    );
}

// =====================================
// BROADCAST DEVICE LIST
// =====================================

function broadcastDevices(roomId) {
    const state = roomStates.get(roomId);

    if (!state) return;

    const devices = state.devices.map((device) => ({
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        isHost: device.deviceId === state.hostDeviceId,
    }));

    io.to(roomId).emit("device-list", devices);
    io.to(roomId).emit("device-count", devices.length);
}

// =====================================
// HOST NOTIFICATION
// =====================================

function notifyHost(roomId, event, data) {
    const state = roomStates.get(roomId);

    if (!state) return;

    const host = state.devices.find(
        (device) => device.deviceId === state.hostDeviceId
    );

    if (host) {
        io.to(host.socketId).emit(event, data);
    }
}

// =====================================
// HOST TRANSFER
// =====================================

function transferHost(roomId) {
    const state = roomStates.get(roomId);

    if (!state || state.devices.length === 0) return;

    const newHost = state.devices[0];

    state.hostDeviceId = newHost.deviceId;

    io.to(roomId).emit("host-changed", {
        deviceId: newHost.deviceId,
        deviceName: newHost.deviceName,
    });

    broadcastDevices(roomId);
}

// =====================================
// DELETE COMPLETE ROOM
// =====================================

async function deleteRoomCompletely(roomId) {
    const state = roomStates.get(roomId);

    if (state && state.devices.length > 0) return;

    try {
        const files = await File.find({ roomId });

        const uploadDir = path.join(__dirname, "uploads");

        for (const file of files) {
            const filePath = path.join(
                uploadDir,
                path.basename(file.storedName)
            );

            try {
                await fs.promises.unlink(filePath);
            } catch (error) {
                if (error.code !== "ENOENT") throw error;
            }
        }

        await File.deleteMany({ roomId });
        await Room.deleteOne({ roomId });

        // Delete state only if it is still the same state.
        if (roomStates.get(roomId) === state) {
            roomStates.delete(roomId);
        }

        console.log(`Room ${roomId} deleted completely`);
    } catch (error) {
        console.error("Room cleanup error:", error);
    }
}

// =====================================
// REMOVE SOCKET FROM ROOM
// =====================================

function removeSocketFromRoom(socket, roomId, intentional = false) {
    const state = roomStates.get(roomId);

    if (!state) return;

    const device = getDeviceBySocket(roomId, socket.id);

    if (!device) return;

    state.devices = state.devices.filter(
        (item) => item.socketId !== socket.id
    );

    socket.leave(roomId);

    if (device.deviceId === state.hostDeviceId) {
        if (state.devices.length > 0) {
            transferHost(roomId);
        } else {
            state.hostDeviceId = null;
        }
    }

    broadcastDevices(roomId);

    console.log(`${device.deviceName} left room ${roomId}`);

    if (state.devices.length === 0) {
        scheduleRoomCleanup(roomId);
    }
}

// =====================================
// SOCKET CONNECTION
// =====================================

io.on("connection", (socket) => {
    console.log("Socket connected:", socket.id);

    // =================================
    // JOIN ROOM
    // =================================

    socket.on("join-room", async (data) => {
        try {
            const roomId = (
                typeof data === "string"
                    ? data
                    : data?.roomId
            )?.trim().toUpperCase();

            const deviceId =
                typeof data === "object"
                    ? data?.deviceId
                    : null;

            const deviceName =
                typeof data === "object"
                    ? data?.deviceName
                    : "Unknown Device";

            if (!roomId || !deviceId) {
                socket.emit("room-error", {
                    message: "Invalid room or device information",
                });
                return;
            }

            const room = await Room.findOne({
                roomId,
                active: true,
            });

            if (!room) {
                socket.emit("room-error", {
                    message: "Room not found or inactive",
                });
                return;
            }

            const state = getRoomState(roomId);

            // Cancel pending deletion when a device rejoins
            cancelRoomCleanup(roomId);

            if (state.closing) {
                socket.emit("room-error", {
                    message: "Room is currently closing",
                });
                return;
            }

            // Existing device reconnect
            const existingDevice = state.devices.find(
                (device) => device.deviceId === deviceId
            );

            if (existingDevice) {
                const previousSocketId = existingDevice.socketId;

                if (previousSocketId !== socket.id) {
                    const previousSocket =
                        io.sockets.sockets.get(previousSocketId);

                    if (previousSocket) {
                        previousSocket.leave(roomId);
                    }

                    existingDevice.socketId = socket.id;
                }

                socket.join(roomId);

                socket.emit("room-joined", {
                    roomId,
                    roomName: room.roomName,
                    deviceId,
                    isHost: deviceId === state.hostDeviceId,
                });

                broadcastDevices(roomId);
                return;
            }

            // Removed device needs approval
            if (state.removedDevices.has(deviceId)) {
                state.requests.set(deviceId, {
                    socketId: socket.id,
                    deviceId,
                    deviceName,
                });

                notifyHost(roomId, "approval-pending", {
                    deviceId,
                    deviceName,
                });

                socket.emit("device-approval-request", {
                    roomId,
                    message: "Host approval required",
                });

                return;
            }

            // First device becomes host
            if (state.devices.length === 0) {
                state.hostDeviceId = deviceId;
            }

            state.devices.push({
                deviceId,
                deviceName,
                socketId: socket.id,
                joinedAt: new Date(),
            });

            socket.join(roomId);

            socket.emit("room-joined", {
                roomId,
                roomName: room.roomName,
                deviceId,
                isHost: deviceId === state.hostDeviceId,
            });

            broadcastDevices(roomId);

            console.log(`${deviceName} joined room ${roomId}`);
        } catch (error) {
            console.error("Join room error:", error);

            socket.emit("room-error", {
                message: "Unable to join room",
            });
        }
    });

    // =================================
    // DEVICE APPROVAL REQUEST
    // =================================

    socket.on("device-approval-request", (data) => {
        try {
            const { roomId, deviceId, deviceName } = data || {};

            if (!roomId || !deviceId) return;

            const state = roomStates.get(roomId);

            if (!state || !state.removedDevices.has(deviceId)) return;

            state.requests.set(deviceId, {
                socketId: socket.id,
                deviceId,
                deviceName: deviceName || "Unknown Device",
            });

            notifyHost(roomId, "approval-pending", {
                deviceId,
                deviceName: deviceName || "Unknown Device",
            });
        } catch (error) {
            console.error("Approval request error:", error);
        }
    });

    // =================================
    // APPROVE DEVICE
    // =================================

    socket.on("approve-device", async (data) => {
        try {
            const { roomId, deviceId } = data || {};

            const state = roomStates.get(roomId);

            if (!state) return;

            const host = getDeviceBySocket(roomId, socket.id);

            if (!host || host.deviceId !== state.hostDeviceId) {
                socket.emit("host-action-error", {
                    message: "Only the host can approve devices",
                });
                return;
            }

            const request = state.requests.get(deviceId);

            if (!request) return;

            const targetSocket = io.sockets.sockets.get(
                request.socketId
            );

            if (!targetSocket) {
                state.requests.delete(deviceId);
                return;
            }

            const room = await Room.findOne({ roomId });

            state.removedDevices.delete(deviceId);
            state.requests.delete(deviceId);

            state.devices.push({
                deviceId,
                deviceName: request.deviceName,
                socketId: request.socketId,
                joinedAt: new Date(),
            });

            targetSocket.join(roomId);

            targetSocket.emit("approval-granted", {
                roomId,
                deviceId,
                roomName: room?.roomName || "Shared Room",
            });

            targetSocket.emit("room-joined", {
                roomId,
                deviceId,
                isHost: false,
            });

            broadcastDevices(roomId);

            console.log(`Device ${deviceId} approved in ${roomId}`);
        } catch (error) {
            console.error("Approve device error:", error);
        }
    });

    // =================================
    // REJECT DEVICE
    // =================================

    socket.on("reject-device", (data) => {
        try {
            const { roomId, deviceId } = data || {};

            const state = roomStates.get(roomId);

            if (!state) return;

            const host = getDeviceBySocket(roomId, socket.id);

            if (!host || host.deviceId !== state.hostDeviceId) {
                socket.emit("host-action-error", {
                    message: "Only the host can reject devices",
                });
                return;
            }

            const request = state.requests.get(deviceId);

            if (!request) return;

            const targetSocket = io.sockets.sockets.get(
                request.socketId
            );

            if (targetSocket) {
                targetSocket.emit("approval-rejected", {
                    message: "Host rejected your request",
                });
            }

            state.requests.delete(deviceId);

            console.log(`Device ${deviceId} rejected from ${roomId}`);
        } catch (error) {
            console.error("Reject device error:", error);
        }
    });

    // =================================
    // HOST REMOVE DEVICE
    // =================================

    socket.on("host-remove-device", (data) => {
        try {
            const { roomId, deviceId } = data || {};

            const state = roomStates.get(roomId);

            if (!state) return;

            const host = getDeviceBySocket(roomId, socket.id);

            if (!host || host.deviceId !== state.hostDeviceId) {
                socket.emit("host-action-error", {
                    message: "Only the host can remove devices",
                });
                return;
            }

            if (deviceId === state.hostDeviceId) {
                socket.emit("host-action-error", {
                    message: "Host cannot remove themselves",
                });
                return;
            }

            const target = state.devices.find(
                (device) => device.deviceId === deviceId
            );

            if (!target) return;

            state.removedDevices.add(deviceId);

            state.devices = state.devices.filter(
                (device) => device.deviceId !== deviceId
            );

            const targetSocket = io.sockets.sockets.get(
                target.socketId
            );

            if (targetSocket) {
                targetSocket.emit("device-removed", {
                    roomId,
                    message: "Host removed you from this room",
                });

                targetSocket.leave(roomId);
            }

            broadcastDevices(roomId);

            console.log(`Device ${deviceId} removed from ${roomId}`);
        } catch (error) {
            console.error("Remove device error:", error);
        }
    });

    // =================================
    // LEAVE ROOM
    // =================================

    socket.on("leave-room", (data) => {
        try {
            const roomId = (
                typeof data === "string"
                    ? data
                    : data?.roomId
            )?.trim().toUpperCase();

            if (!roomId) return;

            removeSocketFromRoom(socket, roomId, true);
        } catch (error) {
            console.error("Leave room error:", error);
        }
    });

    // =================================
    // DISCONNECT
    // =================================

    socket.on("disconnect", () => {
        console.log("Socket disconnected:", socket.id);

        for (const [roomId] of roomStates.entries()) {
            const device = getDeviceBySocket(roomId, socket.id);

            if (!device) continue;

            removeSocketFromRoom(socket, roomId, false);

            console.log(
                `${device.deviceName} disconnected from ${roomId}`
            );
        }
    });
});

// =====================================
// SERVER START
// =====================================

const PORT = process.env.PORT || 5000;

server.listen(PORT, "0.0.0.0", () => {
    console.log("--------------------------------");
    console.log("Syndro Server Started");
    console.log(`Port: ${PORT}`);
    console.log("Local network IP: 10.32.252.146");
    console.log("CORS enabled");
    console.log("--------------------------------");
});
