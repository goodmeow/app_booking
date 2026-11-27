import config from "../../../config/config.js";
import { findActiveRoom, findRoomFloors } from "../../features/events/event.repository.js";
import { roleAllowsMenu } from "../../features/access/menu-access.repository.js";
import { coversAnyFloor } from "../../lib/floors.js";
import { isAdminRole, isSuperAdminRole } from "../../lib/roles.js";

export const onJoinRoom = async (socket, identifier, deps = {}) => {
  const lookupActiveRoom = deps.findActiveRoom || findActiveRoom;
  const lookupRoomFloors = deps.findRoomFloors || findRoomFloors;
  const checkRoleAllowsMenu = deps.roleAllowsMenu || roleAllowsMenu;
  const floorRestrictionEnabled = deps.floorRestriction !== undefined ? deps.floorRestriction : config.floorRestriction;

  const isKiosk = socket.principal?.kind === "kiosk";
  if (isKiosk) {
    const ownIdentifiers = [socket.principal.roomId, socket.principal.email].map(String);
    if (!ownIdentifiers.includes(String(identifier))) throw new Error("Kiosk cannot join another room");
  } else {
    if (!socket.principal) throw new Error("Authentication required");
    const hasCalendarAccess =
      isSuperAdminRole(socket.principal.role) || (await checkRoleAllowsMenu(socket.principal.role, "calendar"));
    if (!hasCalendarAccess) throw new Error("Calendar access required");
  }

  const room = await lookupActiveRoom(identifier);
  if (!room) throw new Error("Room not found");

  if (!isKiosk && floorRestrictionEnabled && !isAdminRole(socket.principal.role)) {
    const [roomWithFloor] = room.floor !== undefined ? [room] : await lookupRoomFloors([room._id]);
    if (!coversAnyFloor(socket.principal, [roomWithFloor?.floor])) {
      throw new Error("Room is outside your allowed floors");
    }
  }

  await socket.join(`room:${room._id}`);
  return room;
};

export const onLeaveRoom = async (socket, identifier) => {
  if (socket.principal?.kind === "kiosk") throw new Error("Kiosk cannot leave its assigned room");
  const room = await findActiveRoom(identifier);
  if (!room) throw new Error("Room not found");
  await socket.leave(`room:${room._id}`);
  return room;
};
