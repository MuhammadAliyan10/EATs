"use client";

import { useState, useTransition } from "react";
import { BusinessHours } from "@/lib/store-hours";
import { saveBusinessHours } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TimePicker } from "@/components/shared/time-picker";
import { DatePicker } from "@/components/shared/date-picker";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { CalendarClock, Plus, Save, Trash2 } from "lucide-react";

const dayNames: { key: keyof BusinessHours["days"]; label: string }[] = [
  { key: "mon", label: "Monday" }, { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" }, { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" }, { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

export function BusinessHoursEditor({ initialHours }: { initialHours: BusinessHours }) {
  const [hours, setHours] = useState(initialHours);
  const [holidayDate, setHolidayDate] = useState("");
  const [pending, startTransition] = useTransition();

  const updateDay = (day: keyof BusinessHours["days"], field: "enabled" | "opensAt" | "closesAt", value: boolean | string) => {
    setHours((current) => ({ ...current, days: { ...current.days, [day]: { ...current.days[day], [field]: value } } }));
  };

  const save = () => startTransition(async () => {
    const result = await saveBusinessHours(hours);
    if (result.success) toast.success("Business hours saved. Store availability follows this schedule.");
    else toast.error(result.error);
  });

  const addClosedDate = () => {
    if (!holidayDate || hours.closedDates.includes(holidayDate)) return;
    setHours((current) => ({ ...current, closedDates: [...current.closedDates, holidayDate].sort() }));
    setHolidayDate("");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><CalendarClock className="h-5 w-5" /> Business hours</CardTitle>
        <CardDescription>When scheduling is enabled, checkout closes outside these hours. Closed dates override the weekly schedule.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between rounded-md border p-4">
          <div>
            <Label htmlFor="schedule-enabled">Use scheduled hours</Label>
            <p className="text-sm text-muted-foreground">Turn this off to control availability only with the Open/Closed switch.</p>
          </div>
          <Switch id="schedule-enabled" checked={hours.enabled} onCheckedChange={(enabled) => setHours((current) => ({ ...current, enabled }))} />
        </div>

        <div className="max-w-sm space-y-2">
          <Label htmlFor="schedule-timezone">Restaurant time zone</Label>
          <Input id="schedule-timezone" value={hours.timeZone} onChange={(event) => setHours((current) => ({ ...current, timeZone: event.target.value }))} placeholder="Asia/Karachi" />
          <p className="text-xs text-muted-foreground">Use an IANA time zone, such as Asia/Karachi or Europe/London.</p>
        </div>

        <div className="space-y-2">
          {dayNames.map(({ key, label }) => (
            <div key={key} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 rounded-md border p-3">
              <Label className="font-medium">{label}</Label>
              <span className="text-sm text-muted-foreground">Closed</span>
              <Switch aria-label={`${label} open`} checked={hours.days[key].enabled} onCheckedChange={(enabled) => updateDay(key, "enabled", enabled)} />
              <div className="flex items-center gap-2">
                <TimePicker label={`${label} opening time`} className="w-auto" value={hours.days[key].opensAt} disabled={!hours.days[key].enabled} onChange={(value) => updateDay(key, "opensAt", value)} />
                <span className="text-muted-foreground">to</span>
                <TimePicker label={`${label} closing time`} className="w-auto" value={hours.days[key].closesAt} disabled={!hours.days[key].enabled} onChange={(value) => updateDay(key, "closesAt", value)} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div>
            <h3 className="font-medium">Holiday closures</h3>
            <p className="text-sm text-muted-foreground">Orders are automatically disabled for these local calendar dates.</p>
          </div>
          <div className="flex max-w-sm gap-2">
            <DatePicker label="Closed date" value={holidayDate} onChange={setHolidayDate} className="h-9 min-w-40" />
            <Button type="button" variant="outline" onClick={addClosedDate} disabled={!holidayDate || hours.closedDates.length >= 100}><Plus className="mr-2 h-4 w-4" />Add</Button>
          </div>
          {hours.closedDates.length > 0 && <ul className="space-y-2">
            {hours.closedDates.map((date) => <li key={date} className="flex max-w-sm items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span>{date}</span><Button type="button" variant="ghost" size="icon" aria-label={`Remove ${date}`} onClick={() => setHours((current) => ({ ...current, closedDates: current.closedDates.filter((value) => value !== date) }))}><Trash2 className="h-4 w-4" /></Button>
            </li>)}
          </ul>}
        </div>

        <div className="flex justify-end border-t pt-4">
          <Button type="button" onClick={save} disabled={pending}><Save className="mr-2 h-4 w-4" />{pending ? "Saving…" : "Save business hours"}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
