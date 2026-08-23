import { todayKey } from "../utils.js";
import { renderDay } from "./day.js";

export function openToday(user, hooks) {
  renderDay(user, todayKey(), hooks);
}
