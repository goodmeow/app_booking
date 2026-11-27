import { badRequest } from "../../lib/http-error.js";
import {
  addUserCard,
  changeUserPassword,
  createUser,
  deleteUser,
  deleteUserCard,
  editUser,
  getUser,
  getUsers,
  markUserCardLost,
  reactivateUserCard,
  replaceUserCard,
} from "./user.service.js";
import { importUsers } from "./user.import.service.js";
import { roleAllowsMenu } from "../access/menu-access.repository.js";
import { isSuperAdminRole } from "../../lib/roles.js";

const canManageUsers = async (principal) =>
  isSuperAdminRole(principal?.role) || (await roleAllowsMenu(principal?.role, "users"));

const run = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(error);
  }
};

export const list = run(async (req, res) => {
  const manageUsers = await canManageUsers(req.auth);
  res.json(await getUsers(req.auth, req.query, { manageUsers }));
});
export const read = run(async (req, res) => {
  const manageUsers = await canManageUsers(req.auth);
  res.json(await getUser(req.params.userId, req.auth, { manageUsers }));
});
export const create = run(async (req, res) => res.status(201).json(await createUser(req.body, req.auth)));
export const bulkImport = run(async (req, res) => res.json(await importUsers(req.body, req.auth)));
export const update = run(async (req, res) => res.json(await editUser(req.params.userId, req.body, req.auth)));
export const remove = run(async (req, res) => res.json(await deleteUser(req.params.userId, req.auth)));

// POST /api/users/:userId/cards — a second card is allowed, a third active card
// is not. The service owns the limit, the controller only forwards the number.
export const addCard = run(async (req, res) => {
  const card = await addUserCard(req.params.userId, req.body?.card_number, { principal: req.auth });
  res.status(201).json(card);
});

// PATCH /api/users/:userId/cards/:cardId — handles card number replacement and
// lost/active status transitions. Use DELETE /:userId/cards/:cardId to remove
// a mistyped or retired card permanently.
export const updateCardStatus = run(async (req, res) => {
  if (Object.hasOwn(req.body || {}, "card_number")) {
    return res.json(await replaceUserCard(req.params.userId, req.params.cardId, req.body.card_number, req.auth));
  }
  const status = req.body?.status;
  if (status === "lost") {
    return res.json(await markUserCardLost(req.params.userId, req.params.cardId, req.auth));
  }
  if (status === "active") {
    return res.json(await reactivateUserCard(req.params.userId, req.params.cardId, req.auth));
  }
  throw badRequest("INVALID_CARD_STATUS", 'Only status "lost" or "active" is supported');
});

export const removeCard = run(async (req, res) => {
  res.json(await deleteUserCard(req.params.userId, req.params.cardId, req.auth));
});

export const changePassword = run(async (req, res) => {
  const result = await changeUserPassword(req.body, req.auth);
  for (const device of result.revokedDevices) {
    req.io?.of("/").in(`device:${device.device_id}`).disconnectSockets(true);
  }
  res.json({
    message: "Password successfully changed",
    ...(result.token ? { token: result.token, user: result.user } : {}),
  });
});
