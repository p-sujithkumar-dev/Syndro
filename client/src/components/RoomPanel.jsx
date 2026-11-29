import { useState } from "react";
import "../style/room-panel.css";
import { Copy, Check, Plus, LogIn, DoorOpen, Loader2 } from "lucide-react";

export default function RoomPanel({ roomId, roomName, onCreate, onJoin }) {
  const [inputRoomName, setInputRoomName] = useState("");
  const [joinId, setJoinId] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [copied, setCopied] = useState(false);

  // =====================================
  // CREATE ROOM
  // =====================================

  const handleCreate = async () => {
    if (creating) return;

    setCreating(true);

    try {
      await onCreate(inputRoomName.trim() || "My Shared Room");

      setInputRoomName("");
    } catch (error) {
      console.error("Create Room Error:", error);
    } finally {
      setCreating(false);
    }
  };

  // =====================================
  // JOIN ROOM
  // =====================================

  const handleJoin = async () => {
    const cleanId = joinId.trim().toUpperCase();

    if (!cleanId || joining) return;

    setJoining(true);

    try {
      await onJoin(cleanId);
    } catch (error) {
      console.error("Join Room Error:", error);
    } finally {
      setJoining(false);
    }
  };

  // =====================================
  // COPY ROOM ID
  // =====================================

  const copyRoomId = async () => {
    if (!roomId) return;

    try {
      await navigator.clipboard.writeText(roomId);

      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (error) {
      console.error("Copy failed:", error);
    }
  };

  // =====================================
  // RENDER
  // =====================================

  return (
    <section className="room-panel">
      {!roomId ? (
        <div className="room-options">
          {/* CREATE ROOM */}

          <div className="room-option-card">
            <div className="room-option-icon create-icon">
              <Plus size={23} />
            </div>

            <h2>Create a Room</h2>

            <p>
              Create a private workspace and share files with other devices.
            </p>

            <input
              type="text"
              placeholder="Enter room name"
              value={inputRoomName}
              onChange={(e) => setInputRoomName(e.target.value)}
              maxLength={40}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
              }}
              disabled={creating}
            />

            <button
              className="create-room-btn"
              onClick={handleCreate}
              disabled={creating}
              type="button"
            >
              {creating ? (
                <Loader2 size={17} className="delete-spinner" />
              ) : (
                <Plus size={17} />
              )}

              {creating ? "Creating..." : "Create Room"}
            </button>
          </div>

          {/* JOIN ROOM */}

          <div className="room-option-card">
            <div className="room-option-icon join-icon">
              <LogIn size={23} />
            </div>

            <h2>Join a Room</h2>

            <p>Enter the Room ID shared by another device to request access.</p>

            <input
              type="text"
              placeholder="Enter Room ID"
              value={joinId}
              onChange={(e) => setJoinId(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleJoin();
              }}
              maxLength={8}
              disabled={joining}
            />

            <button
              className="join-room-btn"
              onClick={handleJoin}
              disabled={!joinId.trim() || joining}
              type="button"
            >
              {joining ? (
                <Loader2 size={17} className="delete-spinner" />
              ) : (
                <LogIn size={17} />
              )}

              {joining ? "Joining..." : "Join Room"}
            </button>
          </div>
        </div>
      ) : (
        /* ACTIVE ROOM */

        <div className="active-room-card">
          <div className="active-room-info">
            <div className="active-room-icon">
              <DoorOpen size={24} />
            </div>

            <div>
              <span className="active-room-label">ACTIVE ROOM</span>

              <h2>You're connected!</h2>

              <p>Share this Room ID with other devices.</p>
            </div>
          </div>

          {/* ROOM DETAILS */}

          <div className="room-id-box">
            <div className="room-details">
              <span>ROOM NAME</span>

              <strong className="room-name-text">
                {roomName || "My Shared Room"}
              </strong>
            </div>

            <div className="room-details">
              <span>ROOM ID</span>

              <strong>{roomId}</strong>
            </div>

            {/* COPY BUTTON */}

            <button
              className="copy-room-btn"
              onClick={copyRoomId}
              title={copied ? "Copied" : "Copy Room ID"}
              aria-label="Copy Room ID"
              type="button"
            >
              {copied ? <Check size={19} /> : <Copy size={19} />}
            </button>
          </div>

          {/* SHARE MESSAGE */}

          <p className="room-share-hint">
            {copied
              ? "Room ID copied successfully!"
              : "Share this code with devices you want to connect."}
          </p>
        </div>
      )}
    </section>
  );
}
