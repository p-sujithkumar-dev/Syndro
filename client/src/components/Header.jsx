import "../style/header.css";
import {
  Wifi,
  WifiOff,
  Users,
  ChevronDown,
  CircleUserRound,
  Crown,
  LogOut,
} from "lucide-react";

export default function Header({
  connected,
  devices = [],
  deviceCount = 0,
  isCurrentHost = false,
  deviceId = "",
  joined = false,
  onRemoveDevice,
  onLeaveRoom,
}) {
  return (
    <header className="header">
      <div className="header-inner">
        {/* BRAND */}

        <div className="header-brand">
          <div className="brand-icon">
            <img
              src={`${import.meta.env.BASE_URL}logo.png`}
              alt="Syndro Logo"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          </div>

          <div className="brand-content">
            <h2>Syndro</h2>
            <span>Drop Files, Zero Cables.</span>
          </div>
        </div>

        {/* HEADER ACTIONS */}

        <div className="header-actions">
          {/* DEVICE DROPDOWN */}

          {joined && devices.length > 0 && (
            <div className="header-device-dropdown">
              <details>
                <summary className="header-device-button">
                  <Users size={17} />

                  <span>Devices</span>

                  <span className="header-device-count">{deviceCount}</span>

                  <ChevronDown size={15} className="header-chevron" />
                </summary>

                <div className="header-device-menu">
                  {/* DROPDOWN TITLE */}

                  <div className="header-device-menu-title">
                    <div>
                      <h3>Connected Devices</h3>
                      <p>{deviceCount} devices online</p>
                    </div>
                  </div>

                  {/* DEVICE LIST */}

                  <div className="header-device-list">
                    {devices.map((device) => {
                      const isCurrentDevice = device.deviceId === deviceId;

                      return (
                        <div
                          className="header-device-item"
                          key={device.deviceId}
                        >
                          {/* AVATAR */}

                          <div className="header-device-avatar">
                            <CircleUserRound size={21} />
                          </div>

                          {/* DEVICE INFO */}

                          <div className="header-device-info">
                            <strong>{device.deviceName}</strong>

                            <span>
                              {device.online ? "Online" : "Offline"}

                              {isCurrentDevice && " · This Device"}
                            </span>

                            {device.isHost && (
                              <small>
                                <Crown size={11} />
                                HOST DEVICE
                              </small>
                            )}
                          </div>

                          {/* REMOVE DEVICE */}

                          {isCurrentHost &&
                            !device.isHost &&
                            !isCurrentDevice && (
                              <button
                                className="header-remove-device"
                                onClick={() =>
                                  onRemoveDevice?.(device.deviceId)
                                }
                                disabled={!device.online}
                                title="Remove Device"
                                aria-label={`Remove ${device.deviceName}`}
                                type="button"
                              >
                                <LogOut size={15} />
                              </button>
                            )}

                          {/* ONLINE STATUS */}

                          <span
                            className={
                              device.online
                                ? "header-online-dot"
                                : "header-offline-dot"
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </details>
            </div>
          )}

          {/* CONNECTION STATUS */}

          <div
            className={`connection-status ${connected ? "online" : "offline"}`}
          >
            {connected ? <Wifi size={16} /> : <WifiOff size={16} />}

            <span>{connected ? "Connected" : "Disconnected"}</span>
          </div>

          {/* LEAVE ROOM */}

          {joined && (
            <button
              className="header-leave-button"
              onClick={onLeaveRoom}
              type="button"
              title="Leave Room"
              aria-label="Leave Room"
            >
              <LogOut size={17} />
              <span>Leave</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
