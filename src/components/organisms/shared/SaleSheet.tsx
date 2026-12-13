"use client";

import { useMemo, useRef, useState } from "react";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Button } from "@/components/atoms/Button";
import { Caption } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { FileUploadField } from "@/components/molecules/FileUploadField";
import { FormError } from "@/components/molecules/FormError";
import { FormField } from "@/components/molecules/FormField";
import { Notice } from "@/components/molecules/Notice";
import { FigureTable, Num } from "@/components/organisms/owner/PlTable";
import { NoteRow } from "@/components/organisms/shared/NoteRow";
import { th, td } from "@/components/organisms/shared/tableCell";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { saveAttachment } from "@/lib/attachment-store";
import { attachmentFolder } from "@/lib/forms";
import { baht, dateLabel, qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  channelPrice,
  channelSettles,
  giftKey,
  mutate,
  pointMenus,
  pointOf,
  pointOpen,
  projectOfPoint,
  saleQtyKey,
  saleShortage,
  salesChannels,
  visibleNotes,
  type Actor,
  type Values,
} from "@/lib/store";

/** The latest sales listed under the form (mockup ยอดที่จดล่าสุด). */
const recentCount = 6;

/** A point's sale of a day, the mockup's sheet, for the Owner (jotting for the point, stamped
 *  `actor: "owner"`) and for the point's own account: pieces per menu × channel of the point
 *  (`pointMenus`, the price under each), gifts in the same table, who got them and a proof,
 *  the money each channel reported against pieces × price, the warnings, what the recipes cut
 *  from the point's stock (`saleShortage`), 「ไม่มีขาย」 for the day, and the point's latest
 *  sales with their edit and delete (`NoteRow`). Saving checks through `mutate` and resets. */
export function SaleSheet({
  ws,
  point: pointId,
}: {
  ws: Workspace;
  point: string;
}) {
  const { db, account, today } = ws;
  const point = pointOf(db.config, pointId);
  const project = projectOfPoint(db.config, pointId);
  const booth = project?.type === "booth";
  const [date, setDate] = useState(today);
  const [values, setValues] = useState<Values>({});
  const [proof, setProof] = useState<File | null>(null);
  // Remounts the file field, so a save or a reset clears its pick.
  const [formKey, setFormKey] = useState(0);
  const [ask, setAsk] = useState<"save" | "closed" | null>(null);
  /** The proof as uploaded, so a refused save tried again does not upload it again. */
  const uploaded = useRef<{ file: File; key: string } | null>(null);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const by: Actor =
    account.role === "owner"
      ? { role: "branch", branch: pointId, actor: "owner" }
      : account;

  const channels = salesChannels(db.config, date);
  const pointChannels = (point?.channels ?? []).flatMap((key) =>
    channels.filter((c) => c.key === key && !c.removed),
  );
  const menus = pointMenus(db.config, pointId);
  const set = (key: string, value: string) =>
    setValues((was) => ({ ...was, [key]: value }));
  const n = (key: string) => Number(values[key]) || 0;
  const price = (product: string, channel: string) =>
    channelPrice(db.config, product, channel);

  // Pieces × price per channel of the point: the figure each report is checked against.
  const byChannel = pointChannels.map((c) => {
    const gross = menus.reduce(
      (a, m) =>
        m.channels.includes(c.key)
          ? a +
            n(saleQtyKey(m.product.id, c.key)) *
              (price(m.product.id, c.key) ?? 0)
          : a,
      0,
    );
    const sold = menus.some((m) => n(saleQtyKey(m.product.id, c.key)) > 0);
    return { ...c, gross, sold, gpAmount: (gross * c.gp) / 100 };
  });
  const gross = byChannel.reduce((a, c) => a + c.gross, 0);
  const gp = byChannel.reduce((a, c) => a + c.gpAmount, 0);
  const gifts = menus.reduce((a, m) => a + n(giftKey(m.product.id)), 0);
  const sold = byChannel.some((c) => c.sold);
  const stock = useMemo(
    () => saleShortage(db, { point: pointId, date, values }),
    [db, pointId, date, values],
  );

  const outside = booth && point && !pointOpen(point, date);
  const negative = Object.entries(values).some(
    ([key, v]) => key !== "giftTo" && Number(v) < 0,
  );
  const warnings = [
    ...byChannel.flatMap((c) => {
      if (!c.sold) return [];
      if ((values[c.key] ?? "") === "")
        return [
          `${c.name}: ยังไม่ได้จดยอดตามรายงานช่องทาง (บันทึกได้ จะแสดงเป็น "ยังไม่ได้จด")`,
        ];
      const off = Math.abs(n(c.key) - c.gross);
      return off > 0.5
        ? [
            `${c.name}: ยอดตามรายงาน ${baht(n(c.key))} ต่างจากจำนวน × ราคา ${baht(c.gross)} อยู่ ${baht(off)}`,
          ]
        : [];
    }),
    ...(stock.short
      ? [
          `สต๊อกไม่พอตามสูตร: ${stock.rows
            .filter((r) => r.short)
            .map(
              (r) =>
                `${r.name} ต้องใช้ ${qty(r.need)} มี ${qty(r.held)} ${r.unit}`,
            )
            .join(" · ")}`,
        ]
      : []),
    ...(gifts && !values.giftTo?.trim()
      ? ["กล่องแจก: ยังไม่ได้ใส่ว่าแจกให้ใคร"]
      : []),
  ];
  const outsideText =
    point && outside
      ? `${point.name} ขายช่วง ${dateLabel(point.from)}–${dateLabel(point.to)} แต่วันที่ที่จดคือ ${dateLabel(date)}`
      : "";

  const reset = () => {
    setValues({});
    setProof(null);
    uploaded.current = null;
    setFormKey((k) => k + 1);
  };
  const save = async (closed: boolean) => {
    setAsk(null);
    const next = await run(async () => {
      const input: Values = closed ? { closed: "1" } : { ...values };
      if (!closed && proof) {
        input.attachment = proof.name;
        if (uploaded.current?.file !== proof)
          uploaded.current = {
            file: proof,
            key: await saveAttachment(proof, attachmentFolder("sale", input)),
          };
        input.attachmentStorageKey = uploaded.current.key;
      }
      return mutate(latestDatabase(), by, "sale", input, "", date);
    });
    if (!next) return;
    ws.setToast(
      closed
        ? `บันทึกแล้ว: ${booth ? "บูธไม่เปิด" : "สาขาปิด / ไม่มีขาย"} ${dateLabel(date)}`
        : "บันทึกยอดขายแล้ว · ตัดสต๊อกตามสูตร",
    );
    reset();
  };
  const onSave = () => {
    setError("");
    if (negative) return setError("จำนวนและยอดเงินต้องไม่ติดลบ");
    if (!sold && !gifts) return setError("ยังไม่ได้ใส่จำนวนขายหรือกล่องแจก");
    if (warnings.length || outside) setAsk("save");
    else void save(false);
  };

  const recent = visibleNotes(db, account)
    .filter((e) => e.kind === "sale" && e.branch === pointId)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, recentCount);

  if (!point) return <Notice tone="warning">ไม่พบจุดขายนี้</Notice>;
  // Typed on the sheet: a closed day saves none of it.
  const typed = !!proof || Object.values(values).some((v) => v.trim() !== "");
  const closedText = booth ? "วันนี้บูธไม่เปิด" : "วันนี้สาขาปิด / ไม่มีขาย";
  return (
    <div className="flex flex-col gap-4">
      {booth && (
        <Notice tone="info" className="my-0">
          {point.name}{" "}
          {point.from
            ? `ขายช่วง ${dateLabel(point.from)}–${dateLabel(point.to)}`
            : "ยังไม่ได้จดวันงาน"}{" "}
          · ช่องทาง:{" "}
          {pointChannels
            .map((c) => `${c.name}${c.gp ? ` (ส่วนแบ่ง ${c.gp}%)` : ""}`)
            .join(" · ")}
        </Notice>
      )}
      <Panel aria-label="จดยอดขาย" className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-3">
          <dl className="m-0 grid min-w-0 flex-[3] basis-80 grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3">
            {[
              ["โปรเจกต์", project?.name ?? "–"],
              ["จุดขาย", point.name],
              [
                "ผู้จด",
                account.role === "owner"
                  ? `Owner · แทน ${point.name}`
                  : account.name,
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-caption text-text-secondary">{label}</dt>
                <dd className="m-0 mt-1 font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <FormField label="วันที่ขายจริง" className="m-0 min-w-48 flex-1">
            <DatePicker
              title="วันที่ขายจริง"
              max={today}
              value={date}
              onChange={setDate}
            />
          </FormField>
        </div>
        {outsideText && (
          <Notice tone="warning" className="my-0">
            {outsideText}
          </Notice>
        )}

        <h2 className="m-0 text-h3">จำนวนขายแยกช่องทาง</h2>
        {menus.length === 0 ? (
          <Caption>จุดขายนี้ยังไม่มีเมนูที่ขายในช่องทางของจุดขาย</Caption>
        ) : (
          <FigureTable aria-label="จำนวนขายแยกช่องทาง">
            <thead>
              <tr>
                <th className={th}>สินค้า</th>
                {pointChannels.map((c) => (
                  <th key={c.key} className={`${th} text-right`}>
                    {c.name}
                  </th>
                ))}
                <th className={`${th} text-right`}>กล่องแจก</th>
                <th className={`${th} text-right`}>ยอดขาย</th>
              </tr>
            </thead>
            <tbody>
              {menus.map(({ product, channels: sold }) => (
                <tr key={product.id}>
                  <td className={td}>
                    {product.name}
                    {product.code && (
                      <Caption className="block">{product.code}</Caption>
                    )}
                  </td>
                  {pointChannels.map((c) =>
                    sold.includes(c.key) ? (
                      <Num key={c.key}>
                        <QtyInput
                          label={`${product.name} · ${c.name}`}
                          value={values[saleQtyKey(product.id, c.key)] ?? ""}
                          onChange={(v) =>
                            set(saleQtyKey(product.id, c.key), v)
                          }
                        />
                        <Caption className="block">
                          {price(product.id, c.key) === null
                            ? "ยังไม่มีราคา"
                            : baht(price(product.id, c.key)!)}
                        </Caption>
                      </Num>
                    ) : (
                      <Num key={c.key} className="text-text-secondary">
                        –
                      </Num>
                    ),
                  )}
                  <Num>
                    <QtyInput
                      label={`กล่องแจก ${product.name}`}
                      value={values[giftKey(product.id)] ?? ""}
                      onChange={(v) => set(giftKey(product.id), v)}
                    />
                  </Num>
                  <Num>
                    {baht(
                      sold.reduce(
                        (a, c) =>
                          a +
                          n(saleQtyKey(product.id, c)) *
                            (price(product.id, c) ?? 0),
                        0,
                      ),
                    )}
                  </Num>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        )}
        <div key={formKey} className="grid gap-x-4 md:grid-cols-2">
          <FormField label="กล่องแจกให้ใคร (Influencer / ลูกค้า)" optional>
            <Input
              value={values.giftTo ?? ""}
              placeholder="เช่น @kinkubnong"
              onChange={(e) => set("giftTo", e.target.value)}
            />
          </FormField>
          <FileUploadField
            label="หลักฐาน (รายงานจากแอป / สลิป)"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.heif"
            optional
            fileName={proof?.name}
            onFile={setProof}
          />
        </div>

        <h2 className="m-0 text-h3">ยอดเงินตามรายงานช่องทาง</h2>
        <FigureTable aria-label="ยอดเงินตามรายงานช่องทาง">
          <thead>
            <tr>
              <th className={th}>ช่องทาง</th>
              <th className={`${th} text-right`}>คำนวณจากจำนวน × ราคา</th>
              <th className={`${th} text-right`}>ยอดตามรายงาน</th>
              <th className={`${th} text-right`}>GP</th>
              <th className={`${th} text-right`}>ควรได้รับ</th>
              <th className={th}>เงินเข้าอย่างไร</th>
            </tr>
          </thead>
          <tbody>
            {byChannel.map((c) => (
              <tr key={c.key}>
                <td className={td}>{c.name}</td>
                <Num>{baht(c.gross)}</Num>
                <Num>
                  <Input
                    variant="table"
                    inputMode="decimal"
                    aria-label={`ยอดตามรายงาน ${c.name}`}
                    placeholder="ยังไม่ได้จด"
                    value={values[c.key] ?? ""}
                    onChange={(e) => set(c.key, e.target.value)}
                  />
                </Num>
                <Num tone={c.sold && c.gp ? "out" : undefined}>
                  {c.sold && c.gp ? (
                    <>
                      {baht(c.gpAmount)} <Caption as="span">{c.gp}%</Caption>
                    </>
                  ) : (
                    "–"
                  )}
                </Num>
                <Num tone={c.sold ? "in" : undefined}>
                  {c.sold ? baht(c.gross - c.gpAmount) : "–"}
                </Num>
                <td className={td}>
                  <Caption as="span">
                    {c.note || channelSettles[c.settle]}
                  </Caption>
                </td>
              </tr>
            ))}
          </tbody>
        </FigureTable>

        {warnings.length > 0 && (
          <Notice tone="warning" className="my-0" aria-label="ข้อเตือน">
            <ul className="m-0 list-disc pl-5">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Notice>
        )}

        <h2 className="m-0 text-h3">ของที่จะตัดจากสต๊อก{point.name}ตามสูตร</h2>
        {stock.rows.length === 0 ? (
          <Caption>ใส่จำนวนขายหรือกล่องแจกแล้วจะเห็นของที่ต้องตัด</Caption>
        ) : (
          <FigureTable aria-label="ของที่จะตัดจากสต๊อก">
            <thead>
              <tr>
                <th className={th}>รายการ</th>
                <th className={`${th} text-right`}>ใช้ตามสูตร</th>
                <th className={`${th} text-right`}>มีที่{point.name}</th>
                <th className={`${th} text-right`}>ต้นทุนประมาณ</th>
              </tr>
            </thead>
            <tbody>
              {stock.rows.map((r) => (
                <tr key={r.id} data-short={r.short || undefined}>
                  <td className={td}>{r.name}</td>
                  <Num tone={r.short ? "warning" : undefined}>
                    {qty(r.need)} {r.unit}
                  </Num>
                  <Num>{qty(r.held)}</Num>
                  <Num>
                    {r.cost === null ? (
                      <MissingMark>ยังไม่มีต้นทุน</MissingMark>
                    ) : (
                      baht(r.cost)
                    )}
                  </Num>
                </tr>
              ))}
            </tbody>
          </FigureTable>
        )}

        <FormError error={error} />
        <div className="flex flex-wrap items-center justify-end gap-3">
          {gross > 0 && (
            <Caption className="mr-auto">
              ยอดขาย {baht(gross)} · GP {baht(gp)} · ควรได้รับ{" "}
              {baht(gross - gp)}
            </Caption>
          )}
          <Button
            disabled={saving || !ws.loaded}
            onClick={() => {
              setError("");
              setAsk("closed");
            }}
          >
            {closedText}
          </Button>
          <Button
            variant="primary"
            tone="success"
            disabled={saving || !ws.loaded}
            onClick={onSave}
          >
            บันทึกยอดขาย
          </Button>
        </div>
      </Panel>

      <Panel aria-label="ยอดที่จดล่าสุด" className="flex flex-col gap-2">
        <h2 className="m-0 text-h3">ยอดที่จดล่าสุด</h2>
        {recent.length === 0 ? (
          <Caption>ยังไม่มียอดขาย</Caption>
        ) : (
          recent.map((e) => <NoteRow key={e.id} entry={e} ws={ws} dated />)
        )}
      </Panel>

      {ask === "closed" && (
        <ConfirmDialog
          title={`บันทึกว่า${booth ? "บูธไม่เปิด" : "สาขาปิด"} วันที่ ${dateLabel(date)}?`}
          saving={saving}
          onConfirm={() => void save(true)}
          onClose={() => setAsk(null)}
        >
          {point.name} · ระบบจะไม่นับวันนี้เป็นวันที่ลืมจดยอดขาย
          {typed &&
            " · จำนวนขาย กล่องแจก ยอดตามรายงาน และหลักฐานที่ใส่ไว้จะไม่ถูกบันทึกและถูกล้าง"}
        </ConfirmDialog>
      )}
      {ask === "save" && (
        <ConfirmDialog
          title="บันทึกยอดขายทั้งที่มีข้อเตือน?"
          saving={saving}
          onConfirm={() => void save(false)}
          onClose={() => setAsk(null)}
        >
          {[outsideText, ...warnings].filter(Boolean).join(" · ")}
        </ConfirmDialog>
      )}
    </div>
  );
}

/** A whole count of pieces in a cell of the sheet. */
function QtyInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      variant="table"
      inputMode="numeric"
      aria-label={label}
      placeholder="0"
      className="w-20"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
