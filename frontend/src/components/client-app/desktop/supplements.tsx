"use client";

import { useMemo } from "react";
import type { CoachClient } from "../../coach/model";
import { groupByTiming } from "../../coach/supplements/group-by-timing";
import {
  dosageForQuantity,
  supplementStatusLabel,
} from "../../coach/supplements/model";
import { supplementsToday } from "../mobile/data";
import "../../coach/supplements/supplements.css";

const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function DesktopSupplements({ client }: { client: CoachClient }) {
  const supplements = useMemo(() => supplementsToday(client), [client]);
  const groups = useMemo(() => groupByTiming(supplements), [supplements]);

  if (!supplements.length)
    return <p className="supp-empty">No supplements prescribed.</p>;

  return (
    <div className="supp-view cd-client-supplements">
      {groups.map((group) => (
        <section
          className="supp-view-group"
          key={group.key || "no-timing"}
          aria-label={`${group.label} supplements`}
        >
          <header className="cd-client-supp-head">
            <h3 className="v8-overline">{group.label}</h3>
            <span>{group.items.length}</span>
          </header>
          <ul className="supp-grid cd-client-supp-grid">
            {group.items.map((item) => {
              const dosage = dosageForQuantity(item.product, item.quantity);
              return (
                <li className="supp-item" key={item.id}>
                  <div className="supp-item-main">
                    <span className="supp-item-title">
                      <strong>
                        {item.product.brand} · {item.product.name}
                      </strong>
                    </span>
                    <small>
                      Quantity: {item.quantity}
                      {item.product.quantityUnit
                        ? ` ${item.product.quantityUnit}`
                        : ""}
                    </small>
                    <small>
                      Dosage:{" "}
                      {dosage
                        ? `${amount.format(dosage.amount)} ${dosage.unit}`
                        : "Not provided"}
                    </small>
                  </div>
                  <div className="supp-item-meta">
                    <span>{item.timing || "No timing set"}</span>
                    <span>{supplementStatusLabel(item.status)}</span>
                    {item.notes ? <small>{item.notes}</small> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
