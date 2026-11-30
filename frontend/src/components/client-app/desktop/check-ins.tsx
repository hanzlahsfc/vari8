"use client";

import { useState } from "react";
import { type CoachClient, formatDate } from "../../coach/model";
import { useCoach } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { templateSetup } from "../../coach/template-setup";
import { Button, Status, Surface } from "../../coach/ui";
import { AthleteCheckIn } from "../check-in";
import { nextCheckIn } from "../mobile/data";

export function DesktopCheckIns({ client }: { client: CoachClient }) {
  const { state } = useCoach();
  const today = useLocalToday();
  const [checkinOpen, setCheckinOpen] = useState(false);
  const next = nextCheckIn(state, client, today);
  const configuration = client.assignment
    ? templateSetup(client.assignment.snapshot, client.assignment.variantId)
    : undefined;
  const submissions = state.submissions
    .filter((submission) => submission.clientId === client.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="cd-checkins">
      <div className="cd-checkins-main">
        {next && (
          <Surface className="cd-client-next">
            <div className="cd-client-next-copy">
              <h2>Next check-in</h2>
              <p className="cd-client-supporting">
                {next.overdue
                  ? `Overdue since ${formatDate(next.date, { weekday: "short", day: "numeric", month: "short" })}`
                  : `Due ${formatDate(next.date, { weekday: "short", day: "numeric", month: "short" })} · in ${next.daysUntil} days`}
              </p>
            </div>
            {!checkinOpen && (
              <Button primary onClick={() => setCheckinOpen(true)}>
                Start check-in
              </Button>
            )}
          </Surface>
        )}
        {checkinOpen && configuration && (
          <AthleteCheckIn
            configuration={configuration}
            client={client}
            hideHistory
          />
        )}
      </div>
      <Surface className="cd-client-history">
        <div className="cd-client-history-head">
          <h2>History</h2>
          <span className="v8-overline">{submissions.length} submitted</span>
        </div>
        {submissions.map((submission) => (
          <div className="cd-client-history-row" key={submission.id}>
            <div className="cd-client-history-copy">
              <strong>
                {formatDate(submission.date, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}
              </strong>
              <small>{submission.type} check-in</small>
              {submission.response && (
                <p className="cd-client-supporting">
                  {submission.response.text}
                </p>
              )}
            </div>
            <Status
              text={submission.response ? "Reviewed" : "Awaiting feedback"}
            />
          </div>
        ))}
        {!submissions.length && (
          <p className="cd-client-supporting">No check-ins submitted yet.</p>
        )}
      </Surface>
    </div>
  );
}
