import { useState } from "react";
import { userCards, activeCardCount, cardLimitReached } from "./user-cards.js";
import { userMutationError } from "./user-api-errors.js";
import {
  useAddUserCardMutation,
  useDeleteUserCardMutation,
  useMarkUserCardLostMutation,
  useReactivateUserCardMutation,
  useReplaceUserCardMutation,
} from "../../redux/services/users.js";

// Owns the card dialog: the cards of the selected user, the new card number, and
// the card mutations. Cards come from the users list row and are patched locally
// with the mutation responses, so the dialog stays correct while the list tag is
// being refetched in the background.
export const useUserCardsDialog = ({ t }) => {
  const [targetUser, setTargetUser] = useState(null);
  const [cards, setCards] = useState([]);
  const [cardNumber, setCardNumber] = useState("");
  const [editingCardId, setEditingCardId] = useState(null);
  const [editingNumber, setEditingNumber] = useState("");
  const [formError, setFormError] = useState("");

  const [addUserCard, { isLoading: isAdding, reset: resetAdd }] = useAddUserCardMutation();
  const [markUserCardLost, { isLoading: isMarkingLost, reset: resetLost }] = useMarkUserCardLostMutation();
  const [reactivateUserCard, { isLoading: isReactivating, reset: resetReactivate }] = useReactivateUserCardMutation();
  const [replaceUserCard, { isLoading: isReplacing, reset: resetReplace }] = useReplaceUserCardMutation();
  const [deleteUserCard, { isLoading: isDeleting, reset: resetDelete }] = useDeleteUserCardMutation();

  const activeCount = activeCardCount({ cards });
  const limitReached = cardLimitReached({ cards });
  const isBusy = isAdding || isMarkingLost || isReactivating || isReplacing || isDeleting;

  const openCards = (user) => {
    resetAdd();
    resetLost();
    resetReactivate();
    resetReplace();
    resetDelete();
    setTargetUser(user);
    setCards(userCards(user));
    setCardNumber("");
    setEditingCardId(null);
    setEditingNumber("");
    setFormError("");
  };

  const close = () => {
    if (isBusy) return;
    setTargetUser(null);
    setCards([]);
    setCardNumber("");
    setEditingCardId(null);
    setEditingNumber("");
    setFormError("");
    resetAdd();
    resetLost();
    resetReactivate();
    resetReplace();
    resetDelete();
  };

  const submitCard = async (event) => {
    event.preventDefault();
    if (!targetUser || isBusy || limitReached) return;
    const number = cardNumber.trim();
    if (!number) return;

    setFormError("");
    try {
      const created = await addUserCard({ userId: targetUser._id, card_number: number }).unwrap();
      setCards((current) => [...current, created]);
      setCardNumber("");
      resetAdd();
    } catch (mutationError) {
      setFormError(userMutationError(mutationError, t, t("users.cardAddError")));
    }
  };

  const markLost = async (card) => {
    if (!targetUser || isMarkingLost || isReactivating || card.status !== "active") return;

    setFormError("");
    try {
      const updated = await markUserCardLost({ userId: targetUser._id, cardId: card.id }).unwrap();
      setCards((current) => current.map((entry) => (entry.id === card.id ? { ...entry, ...updated } : entry)));
      resetLost();
    } catch (mutationError) {
      setFormError(userMutationError(mutationError, t, t("users.cardLostError")));
    }
  };

  const reactivate = async (card) => {
    if (!targetUser || isReactivating || isMarkingLost || card.status !== "lost" || limitReached) return;

    setFormError("");
    try {
      const updated = await reactivateUserCard({ userId: targetUser._id, cardId: card.id }).unwrap();
      setCards((current) => current.map((entry) => (entry.id === card.id ? { ...entry, ...updated } : entry)));
      resetReactivate();
    } catch (mutationError) {
      setFormError(userMutationError(mutationError, t, t("users.cardReactivateError")));
    }
  };

  const startEdit = (card) => {
    if (isBusy) return;
    setEditingCardId(card.id);
    setEditingNumber(card.card_number || "");
    setFormError("");
  };

  const cancelEdit = () => {
    if (isReplacing) return;
    setEditingCardId(null);
    setEditingNumber("");
  };

  const saveEdit = async (card) => {
    if (!targetUser || isBusy) return;
    const number = editingNumber.trim();
    if (!number) return;

    setFormError("");
    try {
      const updated = await replaceUserCard({ userId: targetUser._id, cardId: card.id, card_number: number }).unwrap();
      setCards((current) => current.map((entry) => (entry.id === card.id ? { ...entry, ...updated } : entry)));
      setEditingCardId(null);
      setEditingNumber("");
      resetReplace();
    } catch (mutationError) {
      setFormError(userMutationError(mutationError, t, t("users.cardReplaceError")));
    }
  };

  const deleteCard = async (card) => {
    if (!targetUser || isBusy) return;

    setFormError("");
    try {
      await deleteUserCard({ userId: targetUser._id, cardId: card.id }).unwrap();
      setCards((current) => current.filter((entry) => entry.id !== card.id));
      if (editingCardId === card.id) {
        setEditingCardId(null);
        setEditingNumber("");
      }
      resetDelete();
    } catch (mutationError) {
      setFormError(userMutationError(mutationError, t, t("users.cardDeleteError")));
    }
  };

  return {
    targetUser,
    cards,
    activeCount,
    limitReached,
    cardNumber,
    setCardNumber,
    editingCardId,
    editingNumber,
    setEditingNumber,
    formError,
    isAdding,
    isMarkingLost,
    isReactivating,
    isReplacing,
    isDeleting,
    openCards,
    close,
    submitCard,
    markLost,
    reactivate,
    startEdit,
    cancelEdit,
    saveEdit,
    deleteCard,
  };
};
