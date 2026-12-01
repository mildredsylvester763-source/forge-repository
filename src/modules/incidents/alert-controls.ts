import { AppError } from '../../kernel/errors.ts';

export interface IncidentQuietHours {
  readonly timezone: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly daysOfWeek: readonly number[];
}
export interface IncidentAlertPreferences {
  readonly ownerId: string;
  readonly quietHours: IncidentQuietHours | null;
  readonly minimumRepeatIntervalMinutes: number;
  readonly updatedAt: number;
}
export interface IncidentAlertCreateInput {
  readonly id: string; readonly ownerId: string; readonly incidentId: string;
  readonly source: string; readonly signal: string; readonly eventId: string;
  readonly occurredAt: number; readonly availableAt: number; readonly repeatIntervalMs: number;
}
export interface IncidentAlertRecord {
  readonly id: string; readonly ownerId: string; readonly incidentId: string;
  readonly source: string; readonly signal: string; readonly occurrenceCount: number;
  readonly firstEventId: string; readonly lastEventId: string;
  readonly firstOccurredAt: number; readonly lastOccurredAt: number;
  readonly availableAt: number; readonly status: 'pending' | 'read';
  readonly createdAt: number; readonly readAt: number | null;
}
export interface IncidentAlertMutationResult { readonly alert: IncidentAlertRecord; readonly changed: boolean; }
export interface IncidentAlertInboxItem extends IncidentAlertRecord {
  readonly deliveryState: 'available' | 'deferred' | 'read';
}
export interface IncidentAlertInbox {
  readonly generatedAt: number; readonly limit: number; readonly truncated: boolean;
  readonly alerts: readonly IncidentAlertInboxItem[];
}
export function defaultIncidentAlertPreferences(ownerId: string, updatedAt = 0): IncidentAlertPreferences {
  return { ownerId, quietHours: null, minimumRepeatIntervalMinutes: 0, updatedAt };
}
function exactKeys(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) {
    throw new AppError(400, 'incident_alert_preferences_invalid', field + ' contains an unsupported field: ' + key);
  }
}
function parseTime(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new AppError(400, 'incident_alert_preferences_invalid', field + ' must be a valid 24-hour HH:mm time.');
  }
  return value;
}
export function parseIncidentAlertPreferences(ownerId: string, value: unknown, updatedAt: number): IncidentAlertPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'incident_alert_preferences_invalid', 'Alert preferences must be an object.');
  }
  const input = value as Record<string, unknown>;
  exactKeys(input, ['quietHours', 'minimumRepeatIntervalMinutes'], 'preferences');
  const repeat = input.minimumRepeatIntervalMinutes;
  if (typeof repeat !== 'number' || !Number.isInteger(repeat) || repeat < 0 || repeat > 1440) {
    throw new AppError(400, 'incident_alert_preferences_invalid', 'minimumRepeatIntervalMinutes must be an integer from 0 to 1440.');
  }
  let quietHours: IncidentQuietHours | null = null;
  if (input.quietHours !== null) {
    if (!input.quietHours || typeof input.quietHours !== 'object' || Array.isArray(input.quietHours)) {
      throw new AppError(400, 'incident_alert_preferences_invalid', 'quietHours must be null or a schedule object.');
    }
    const schedule = input.quietHours as Record<string, unknown>;
    exactKeys(schedule, ['timezone', 'startTime', 'endTime', 'daysOfWeek'], 'quietHours');
    if (typeof schedule.timezone !== 'string' || schedule.timezone.trim().length < 1 || schedule.timezone.length > 128) {
      throw new AppError(400, 'incident_alert_preferences_invalid', 'quietHours.timezone must be a valid IANA timezone.');
    }
    const timezone = schedule.timezone.trim();
    try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date(updatedAt)); }
    catch { throw new AppError(400, 'incident_alert_preferences_invalid', 'quietHours.timezone must be a valid IANA timezone.'); }
    const startTime = parseTime(schedule.startTime, 'quietHours.startTime');
    const endTime = parseTime(schedule.endTime, 'quietHours.endTime');
    if (startTime === endTime) throw new AppError(400, 'incident_alert_preferences_invalid', 'quietHours.startTime and endTime must differ.');
    if (!Array.isArray(schedule.daysOfWeek) || schedule.daysOfWeek.length < 1 || schedule.daysOfWeek.length > 7 ||
      !schedule.daysOfWeek.every((day) => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6) ||
      new Set(schedule.daysOfWeek).size !== schedule.daysOfWeek.length) {
      throw new AppError(400, 'incident_alert_preferences_invalid', 'quietHours.daysOfWeek must contain unique weekday numbers from 0 through 6.');
    }
    quietHours = { timezone, startTime, endTime, daysOfWeek: [...schedule.daysOfWeek as number[]].sort((a,b)=>a-b) };
  }
  return { ownerId, quietHours, minimumRepeatIntervalMinutes: repeat, updatedAt };
}
interface ZonedParts { year:number; month:number; day:number; hour:number; minute:number; weekday:number; }
const WEEKDAY: Readonly<Record<string,number>> = {Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6};
function zonedParts(timestamp:number,timezone:string):ZonedParts {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:timezone,weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(timestamp));
  const get=(type:string)=>parts.find(part=>part.type===type)?.value??'';
  const weekday=WEEKDAY[get('weekday')]; if(weekday===undefined) throw new Error('incident_alert_timezone_weekday_unavailable');
  return {year:Number(get('year')),month:Number(get('month')),day:Number(get('day')),hour:Number(get('hour')),minute:Number(get('minute')),weekday};
}
function localDateAfter(parts:ZonedParts,days:number):Pick<ZonedParts,'year'|'month'|'day'> {
  const date=new Date(Date.UTC(parts.year,parts.month-1,parts.day+days));
  return {year:date.getUTCFullYear(),month:date.getUTCMonth()+1,day:date.getUTCDate()};
}
function localTimeToEpoch(date:Pick<ZonedParts,'year'|'month'|'day'>,time:string,timezone:string):number {
  const [hourText,minuteText]=time.split(':');
  const target=Date.UTC(date.year,date.month-1,date.day,Number(hourText),Number(minuteText));
  let guess=target;
  for(let attempt=0;attempt<6;attempt++){
    const actual=zonedParts(guess,timezone);
    const represented=Date.UTC(actual.year,actual.month-1,actual.day,actual.hour,actual.minute);
    const delta=target-represented;
    if(delta===0)return guess;
    guess+=delta;
  }
  return guess;
}
export function quietHoursEndAt(now:number,quietHours:IncidentQuietHours|null):number {
  if(!quietHours)return now;
  const local=zonedParts(now,quietHours.timezone), current=local.hour*60+local.minute;
  const [sh,sm]=quietHours.startTime.split(':').map(Number),[eh,em]=quietHours.endTime.split(':').map(Number);
  const start=sh!*60+sm!,end=eh!*60+em!,days=new Set(quietHours.daysOfWeek);
  let endDate:Pick<ZonedParts,'year'|'month'|'day'>|null=null;
  if(start<end){if(days.has(local.weekday)&&current>=start&&current<end)endDate={year:local.year,month:local.month,day:local.day};}
  else if(days.has(local.weekday)&&current>=start)endDate=localDateAfter(local,1);
  else if(days.has((local.weekday+6)%7)&&current<end)endDate={year:local.year,month:local.month,day:local.day};
  return endDate?Math.max(now,localTimeToEpoch(endDate,quietHours.endTime,quietHours.timezone)):now;
}
