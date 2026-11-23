import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Divider, Drawer, Radio, Space, Tag, Typography } from "antd";
import { useTranslation } from "react-i18next";
import { calendarLocaleForLanguage } from "../i18n/languages.js";
import { formatMeetingDateCue, formatMeetingTimeRange } from "../domain/calendar.js";
import { participantEmail, participantRoomId } from "../domain/events/event-contract.js";
import { getApiError } from "../domain/api-error.js";
import { useDeleteEventByIdMutation, useGetEventDetailsQuery } from "../redux/services/events.js";
import ConfirmDialog from "../components/common/ConfirmDialog.js";

const safeDecode = (value) => {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return String(value);
  }
};

const EventDetailsDrawer = ({ open, event, rooms = [], canMutate = false, onClose, onEdit }) => {
  const { t, i18n } = useTranslation(["calendar", "common"]);
  const locale = calendarLocaleForLanguage(i18n.resolvedLanguage || i18n.language) === "id" ? "id-ID" : "en-GB";
  const { data: participants = [], isError: detailsError } = useGetEventDetailsQuery(event?.id, {
    skip: !open || !event,
  });
  const [removeEvent, removeState] = useDeleteEventByIdMutation();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelScope, setCancelScope] = useState("occurrence");
  const [error, setError] = useState("");
  const isRecurring = Boolean(event?.series_id ?? event?.extendedProps?.series_id);
  const decodedDescription = useMemo(
    () => safeDecode(event?.description ?? event?.extendedProps?.description).trim(),
    [event],
  );

  useEffect(() => {
    setCancelScope("occurrence");
  }, [event?.id, confirmOpen]);

  const roomName = useMemo(() => {
    if (!Array.isArray(participants)) return "";
    const roomParticipant = participants.find((participant) => participantRoomId(participant));
    if (!roomParticipant) return "";
    const roomId = participantRoomId(roomParticipant);
    const email = participantEmail(roomParticipant);
    const room = rooms.find((item) => item._id === roomId || item.email === email);
    return room?.name || email || "";
  }, [participants, rooms]);

  const attendees = useMemo(
    () =>
      Array.isArray(participants)
        ? participants.filter((participant) => !participantRoomId(participant)).map(participantEmail)
        : [],
    [participants],
  );

  const confirmCancel = async () => {
    setError("");
    try {
      await removeEvent({ eventId: event.id, scope: isRecurring ? cancelScope : "occurrence" }).unwrap();
      setConfirmOpen(false);
      onClose();
    } catch (reason) {
      setError(getApiError(reason, t("calendar.cancelError")));
    }
  };

  return (
    <Drawer title={event?.title || t("calendar.untitled")} placement="right" width={420} open={open} onClose={onClose}>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 4 }}>
        {formatMeetingDateCue(event?.start, event?.end, locale)}
      </Typography.Paragraph>
      <Typography.Paragraph>{formatMeetingTimeRange(event?.start, event?.end, locale)}</Typography.Paragraph>

      <Space size={4} wrap style={{ marginBottom: 16 }}>
        <Tag color={event?.checked_in ? "green" : undefined}>
          {event?.checked_in ? t("calendar.checkedIn") : t("calendar.notCheckedIn")}
        </Tag>
        {event?.organizer ? <Tag>{event.organizer}</Tag> : null}
      </Space>

      <Divider />
      <Typography.Text strong>{t("calendar.detailRoom")}</Typography.Text>
      <Typography.Paragraph type="secondary">{roomName || "-"}</Typography.Paragraph>

      {event?.booked_by_name ? (
        <>
          <Typography.Text strong>{t("calendar.detailBookedBy")}</Typography.Text>
          <Typography.Paragraph type="secondary">
            {t("calendar.bookedBy", { name: event.booked_by_name })}
          </Typography.Paragraph>
        </>
      ) : null}

      <Typography.Text strong>{t("calendar.detailAttendees")}</Typography.Text>
      <Typography.Paragraph type="secondary">{attendees.length ? attendees.join(", ") : "-"}</Typography.Paragraph>

      {decodedDescription ? (
        <div style={{ marginBottom: 16 }}>
          <Typography.Text strong>{t("editor.description")}: </Typography.Text>
          <Typography.Text style={{ whiteSpace: "pre-wrap" }}>{decodedDescription}</Typography.Text>
        </div>
      ) : null}

      {detailsError ? (
        <Alert type="warning" showIcon message={t("calendar.detailsLoadError")} style={{ marginBottom: 16 }} />
      ) : null}
      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} /> : null}

      <Space>
        <Button type="primary" disabled={!canMutate} onClick={onEdit}>
          {t("common:actions.edit")}
        </Button>
        <Button danger disabled={!canMutate || removeState.isLoading} onClick={() => setConfirmOpen(true)}>
          {t("calendar.cancelMeeting")}
        </Button>
      </Space>

      <ConfirmDialog
        open={confirmOpen}
        title={t("calendar.cancelTitle")}
        message={
          isRecurring ? (
            <span>
              <span style={{ display: "block", marginBottom: 12 }}>{t("calendar.cancelMessage")}</span>
              <Radio.Group
                value={cancelScope}
                onChange={(changeEvent) => setCancelScope(changeEvent.target.value)}
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
                options={[
                  { value: "occurrence", label: t("editor.scopeOccurrence") },
                  { value: "following", label: t("editor.scopeFollowing") },
                  { value: "series", label: t("editor.scopeSeries") },
                ]}
              />
            </span>
          ) : (
            t("calendar.cancelMessage")
          )
        }
        loading={removeState.isLoading}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={confirmCancel}
      />
    </Drawer>
  );
};

export default EventDetailsDrawer;
