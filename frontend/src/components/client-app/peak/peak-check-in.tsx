"use client";

// The minimal peak check-in: photos in the block's poses, an optional video
// when the block asks for one (Messages attachment handling) and a quick note.
// No questionnaire and no metrics — the tracker already holds the numbers, and
// the coach's review shows that day's row beside these photos.

import { Camera, Check, X } from "lucide-react";
import { useState } from "react";
import type { PeakCheckIn } from "../../coach/athlete/peak-view/peak-model";
import { DemoRecorder, MediaCard } from "../../coach/media";
import {
  type CoachClient,
  formatDate,
  type Media,
  type Submission,
  uid,
} from "../../coach/model";
import { useCoach } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { Button } from "../../coach/ui";
import { TextArea } from "../../vari8/inputs";
import { downscaleImage } from "./photos";

export function PeakCheckInForm({
  client,
  peak,
}: {
  client: CoachClient;
  peak: PeakCheckIn;
}) {
  const { setState } = useCoach();
  const today = useLocalToday();
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [video, setVideo] = useState<Media | undefined>();
  const [note, setNote] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const submit = () => {
    const photoList = Object.entries(photos)
      .filter(([, src]) => !!src)
      .map(([pose, src]) => ({ pose, src, question: "peak" }));
    const answers = [
      photoList.length
        ? {
            question: "Photos",
            answer: `${String(photoList.length)} photo${photoList.length === 1 ? "" : "s"}`,
          }
        : undefined,
      video ? { question: "Video", answer: video.name } : undefined,
    ].filter(
      (answer): answer is { question: string; answer: string } => !!answer,
    );
    const submission: Submission = {
      id: uid("submission"),
      clientId: client.id,
      date: today,
      eventId: peak.extraId ?? `recurring:${client.id}:${today}`,
      type: "Custom",
      answers,
      metrics: [],
      visuals: photoList.map(
        (photo) =>
          `${photo.pose} · ${formatDate(today, { day: "numeric", month: "long" })}`,
      ),
      photos: photoList,
      note: note.trim(),
      flags: [],
      form: "peak",
      ...(video ? { video } : {}),
    };
    setState((s) => ({ ...s, submissions: [...s.submissions, submission] }));
    setSubmitted(true);
  };

  if (submitted)
    return (
      <section className="cd-preview-section" aria-label="Peak check-in">
        <div className="ca-checkin-done">
          <Check size={20} aria-hidden="true" />
          <div>
            <h2>Check-in sent</h2>
            <p className="cd-muted">
              Your coach will see these photos next to today&apos;s tracker row.
            </p>
          </div>
        </div>
      </section>
    );

  const poseList = peak.poses;
  return (
    <section className="cd-preview-section" aria-label="Peak check-in form">
      <h2>Peak check-in</h2>
      <p className="cd-muted">
        {formatDate(today, { weekday: "long", day: "numeric", month: "long" })}{" "}
        · photos, {peak.video ? "an optional video and " : ""}a quick note.
      </p>
      <div className="ca-checkin-form">
        <div className="ca-photo-question">
          <span className="ca-photo-question-label">Photos</span>
          <div className="ca-photo-grid">
            {poseList.map((pose) => {
              const src = photos[pose];
              return (
                <div className="ca-photo-tile" key={pose}>
                  <label className="ca-photo-pick">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      hidden
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (!file) return;
                        const data = await downscaleImage(file);
                        setPhotos((current) => ({ ...current, [pose]: data }));
                      }}
                    />
                    {src ? (
                      // biome-ignore lint/performance/noImgElement: demo photo previews are dynamic data srcs
                      <img src={src} alt={pose} />
                    ) : (
                      <span className="ca-photo-empty">
                        <Camera size={20} aria-hidden="true" />
                        <b>{pose}</b>
                      </span>
                    )}
                  </label>
                  {src ? (
                    <button
                      type="button"
                      className="ca-photo-remove"
                      aria-label={`Remove ${pose} photo`}
                      onClick={() =>
                        setPhotos((current) => {
                          const next = { ...current };
                          delete next[pose];
                          return next;
                        })
                      }
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          <span className="cd-caption">
            {Object.keys(photos).length} of {poseList.length} poses added.
            Light, consistent conditions are enough.
          </span>
        </div>
        {peak.video && (
          <div className="ca-checkin-field">
            <span className="ca-photo-question-label">Video · optional</span>
            {video ? (
              <MediaCard item={video} onRemove={() => setVideo(undefined)} />
            ) : (
              <DemoRecorder kind="video" onAttach={(item) => setVideo(item)} />
            )}
          </div>
        )}
        <div className="ca-checkin-field">
          <TextArea
            label="Quick note · optional"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Anything your coach should know today?"
          />
        </div>
        <Button primary className="ca-checkin-submit" onClick={submit}>
          Submit check-in
        </Button>
      </div>
    </section>
  );
}
