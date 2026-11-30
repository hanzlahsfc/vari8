"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AthleteOverview } from "../../coach/athlete/overview";
import { currentPhase } from "../../coach/athlete/timeline";
import { AthleteTimelineTab } from "../../coach/athlete/timeline-tab";
import { AthleteTrackerTab } from "../../coach/athlete/tracker-tab";
import type { CoachClient } from "../../coach/model";
import { PaneScope } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { Avatar } from "../../coach/ui";
import { Tabs } from "../../vari8/components";
import { DesktopCheckIns } from "./check-ins";
import { DesktopMessages } from "./messages";
import { DesktopPlans } from "./plans";
import "./desktop.css";

const TABS = [
  "Overview",
  "Tracker",
  "Timeline",
  "Plans",
  "Messages",
  "Check-ins",
] as const;
type Tab = (typeof TABS)[number];
const SLUGS: Record<Tab, string> = {
  Overview: "overview",
  Tracker: "tracker",
  Timeline: "timeline",
  Plans: "plans",
  Messages: "messages",
  "Check-ins": "check-ins",
};

export function ClientDesktop({ client }: { client: CoachClient }) {
  const today = useLocalToday();
  const router = useRouter();
  const params = useSearchParams();
  const slug = params.get("tab") ?? "overview";
  const tab =
    (Object.entries(SLUGS).find(([, v]) => v === slug)?.[0] as Tab) ??
    "Overview";
  const [planDetail, setPlanDetail] = useState<string | undefined>();
  const setTab = (t: Tab) => {
    const q = new URLSearchParams(params.toString());
    if (t === "Overview") q.delete("tab");
    else q.set("tab", SLUGS[t]);
    router.replace(`/client?${q.toString()}`);
  };
  const openFromCard = (t: string, plan?: string) => {
    const found = (Object.entries(SLUGS).find(([k]) => k === t)?.[0] ??
      t) as Tab;
    setTab(TABS.includes(found) ? found : "Overview");
    if (t === "Plans" && plan) setPlanDetail(plan);
  };
  const phase = currentPhase(client.phases, today);
  const subline = phase
    ? `${phase.name} · Week ${String(phase.week)} of ${String(phase.weeks)}`
    : [client.label, client.phase].filter(Boolean).join(" · ");
  return (
    <div className="cd-client-desktop">
      <div className="cd-client-frame">
        <header className="ap-header">
          <div className="ap-header-id">
            <Avatar client={client} />
            <div className="ap-header-text">
              <h1>{client.name}</h1>
              {subline && <p className="ap-sub">{subline}</p>}
              {client.email && <p className="ap-meta">{client.email}</p>}
            </div>
          </div>
        </header>
        <Tabs
          label="Client view"
          value={tab}
          onValueChange={(v) => setTab(v as Tab)}
          className="cd-profile-tabs"
          items={TABS.map((value) => ({ value, label: value, content: null }))}
        />
        <div
          className={
            tab === "Tracker" ? "cd-client-main has-trk" : "cd-client-main"
          }
        >
          <PaneScope paneId="client-desktop">
            {tab === "Overview" && (
              <AthleteOverview
                client={client}
                viewer="client"
                onOpen={openFromCard}
              />
            )}
            {tab === "Tracker" && (
              <AthleteTrackerTab
                client={client}
                viewer="client"
                onOpen={openFromCard}
              />
            )}
            {tab === "Timeline" && (
              <AthleteTimelineTab
                client={client}
                viewer="client"
                onOpen={openFromCard}
              />
            )}
            {tab === "Plans" && (
              <DesktopPlans
                client={client}
                detail={planDetail}
                onDetail={setPlanDetail}
              />
            )}
            {tab === "Messages" && <DesktopMessages client={client} />}
            {tab === "Check-ins" && <DesktopCheckIns client={client} />}
          </PaneScope>
        </div>
      </div>
    </div>
  );
}
