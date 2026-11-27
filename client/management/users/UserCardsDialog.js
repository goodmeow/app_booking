import React from "react";
import { DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { Alert, Button, Input, List, Popconfirm, Space, Tag, Tooltip, Typography } from "antd";
import FormDialog from "../../components/common/FormDialog.js";
import { CARD_ACTIVE_LIMIT } from "./user-cards.js";

const UserCardsDialog = ({
  open,
  userName,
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
  onClose,
  onAddCard,
  onMarkLost,
  onReactivate,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDeleteCard,
  t,
}) => {
  const isBusy = isAdding || isMarkingLost || isReactivating || isReplacing || isDeleting;
  return (
    <FormDialog
      open={open}
      title={t("users.cardsTitle", { name: userName })}
      formId="user-cards-form"
      loading={isAdding}
      submitDisabled={isBusy || limitReached || !String(cardNumber).trim()}
      submitLabel={t("users.cardAdd")}
      maxWidth="sm"
      onClose={onClose}
      onSubmit={onAddCard}
    >
      <Space direction="vertical" size="middle" style={{ width: "100%", marginTop: 8 }}>
        <Typography.Text type="secondary">
          {t("users.cardsActiveCount", { count: activeCount, max: CARD_ACTIVE_LIMIT })}
        </Typography.Text>
        {formError ? <Alert type="error" showIcon message={formError} /> : null}

        <List
          size="small"
          bordered
          dataSource={cards}
          locale={{ emptyText: t("users.cardNoCards") }}
          renderItem={(card) => {
            const isEditing = editingCardId === card.id;
            return (
              <List.Item style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                {isEditing ? (
                  <>
                    <Input
                      size="small"
                      autoFocus
                      aria-label={t("users.cardEditAria", { number: card.card_number })}
                      style={{ flex: 1 }}
                      value={editingNumber}
                      disabled={isReplacing}
                      onChange={(event) => setEditingNumber(event.target.value)}
                      onPressEnter={(event) => {
                        event.preventDefault();
                        onSaveEdit(card);
                      }}
                    />
                    <Space size={6}>
                      <Button
                        size="small"
                        type="primary"
                        loading={isReplacing}
                        disabled={!String(editingNumber ?? "").trim()}
                        onClick={() => onSaveEdit(card)}
                      >
                        {t("users.cardSave")}
                      </Button>
                      <Button size="small" disabled={isReplacing} onClick={onCancelEdit}>
                        {t("users.cardCancel")}
                      </Button>
                    </Space>
                  </>
                ) : (
                  <>
                    <Space size={8} style={{ minWidth: 0 }}>
                      <Typography.Text strong>{card.card_number}</Typography.Text>
                      <Tag color={card.status === "active" ? "green" : undefined} style={{ marginInlineEnd: 0 }}>
                        {t(card.status === "active" ? "users.cardActive" : "users.cardLost")}
                      </Tag>
                    </Space>
                    <Space size={6} style={{ flexShrink: 0 }}>
                      {card.status === "active" ? (
                        <Button
                          size="small"
                          disabled={isBusy}
                          aria-label={t("users.cardMarkLostAria", { number: card.card_number })}
                          onClick={() => onMarkLost(card)}
                        >
                          {t("users.cardMarkLost")}
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          type="primary"
                          disabled={isBusy || limitReached}
                          aria-label={t("users.cardReactivateAria", { number: card.card_number })}
                          onClick={() => onReactivate(card)}
                        >
                          {t("users.cardReactivate")}
                        </Button>
                      )}
                      <Tooltip title={t("users.cardEdit")}>
                        <Button
                          size="small"
                          icon={<EditOutlined />}
                          disabled={isBusy}
                          aria-label={t("users.cardEditAria", { number: card.card_number })}
                          onClick={() => onStartEdit(card)}
                        />
                      </Tooltip>
                      <Popconfirm
                        title={t("users.cardDeleteConfirm", { number: card.card_number })}
                        okText={t("users.cardDelete")}
                        cancelText={t("users.cardCancel")}
                        okButtonProps={{ danger: true, loading: isDeleting }}
                        onConfirm={() => onDeleteCard(card)}
                      >
                        <Tooltip title={t("users.cardDelete")}>
                          <Button
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            disabled={isBusy}
                            aria-label={t("users.cardDeleteAria", { number: card.card_number })}
                          />
                        </Tooltip>
                      </Popconfirm>
                    </Space>
                  </>
                )}
              </List.Item>
            );
          }}
        />

        <div>
          <Input
            placeholder={t("users.cardAddPlaceholder")}
            disabled={isBusy || limitReached}
            value={cardNumber}
            onChange={(event) => setCardNumber(event.target.value)}
          />
          {limitReached ? <Typography.Text type="secondary">{t("users.cardLimit")}</Typography.Text> : null}
        </div>
      </Space>
    </FormDialog>
  );
};

export default UserCardsDialog;
