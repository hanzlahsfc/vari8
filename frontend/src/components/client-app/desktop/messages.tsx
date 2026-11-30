"use client";

import { Check, Send } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  type CoachClient,
  formatDate,
  type Message,
  uid,
} from "../../coach/model";
import { useCoach } from "../../coach/store";
import { Button } from "../../coach/ui";
import { TextArea } from "../../vari8/inputs";

export function DesktopMessages({ client }: { client: CoachClient }) {
  const { state, setState } = useCoach();
  const [draft, setDraft] = useState("");
  const thread = useRef<HTMLDivElement | null>(null);
  const messages = state.messages
    .filter((message: Message) => message.clientId === client.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  useEffect(() => {
    setState((current) => {
      if (
        !current.messages.some(
          (message) =>
            message.clientId === client.id &&
            message.from === "coach" &&
            !message.read,
        )
      )
        return current;
      return {
        ...current,
        messages: current.messages.map((message) =>
          message.clientId === client.id && message.from === "coach"
            ? { ...message, read: true }
            : message,
        ),
      };
    });
  }, [client.id, setState]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the conversation changes
  useEffect(() => {
    const element = thread.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [client.id, messages.length]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setState((current) => ({
      ...current,
      messages: [
        ...current.messages,
        {
          id: uid("message"),
          clientId: client.id,
          text,
          from: "client",
          date: new Date().toISOString(),
          read: false,
          priority: false,
          attachments: [],
          local: true,
        },
      ],
    }));
    setDraft("");
  };

  return (
    <div className="cd-chat cd-client-chat">
      <header className="cd-chat-header">
        <span className="cd-avatar" aria-hidden="true">
          LM
        </span>
        <div className="cd-chat-person">
          <strong>Liliana</strong>
          <small>Your coach · replies usually within a day</small>
        </div>
      </header>
      <div className="cd-chat-scroll" ref={thread}>
        <div className="cd-thread-top">
          <span>Your coaching conversation</span>
        </div>
        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const newDay =
            !previous ||
            previous.date.slice(0, 10) !== message.date.slice(0, 10);
          const mine = message.from === "client";
          return (
            <Fragment key={message.id}>
              {newDay && (
                <div className="cd-date-divider">
                  <span>
                    {formatDate(message.date, {
                      weekday: "long",
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
              )}
              <div
                className={`cd-message-line ${mine ? "cd-message-coach" : "cd-message-client"}`}
              >
                <div className="cd-bubble">
                  {message.attachments.length > 0 && (
                    <p className="cd-client-attachment">
                      Attachment
                      {message.attachments.length > 1
                        ? `s · ${String(message.attachments.length)}`
                        : ""}
                    </p>
                  )}
                  {message.text && <p>{message.text}</p>}
                  <div className="cd-bubble-meta">
                    <span>
                      {formatDate(message.date, {
                        hour: "2-digit",
                        minute: "2-digit",
                        day: undefined,
                        month: undefined,
                      })}
                    </span>
                    {mine && (
                      <span>
                        Sent
                        <Check size={11} aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Fragment>
          );
        })}
        {!messages.length && (
          <p className="cd-client-chat-empty">
            The conversation starts here. Say hello to your coach.
          </p>
        )}
      </div>
      <div className="cd-composer-area">
        <div className="cd-composer">
          <TextArea
            label={`Message ${client.name.split(" ")[0]}'s coach`}
            labelClassName="cd-composer-label"
            className="cd-composer-textarea"
            size="sm"
            autoGrow
            rows={1}
            placeholder="Write a message…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                send();
              }
            }}
          />
          <Button
            primary
            aria-label="Send message"
            disabled={!draft.trim()}
            onClick={send}
          >
            <Send size={18} />
          </Button>
        </div>
        <div className="cd-composer-hint">
          Enter to send · Shift + Enter for a new line
        </div>
      </div>
    </div>
  );
}
