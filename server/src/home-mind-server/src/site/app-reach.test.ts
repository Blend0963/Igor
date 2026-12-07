import { describe, it, expect } from "vitest";
import { deviceReach } from "./app-router.js";
import { parseRoles } from "./roles.js";

describe("what the tablet of switches may press", () => {
  const [tablet, car] = parseRoles({ roles: [
    { name: "tablette", device: true, views: ["accueil"], dashboards: ["igor-tablette"] },
    { name: "autoradio", device: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }] },
  ] });
  const shown = new Set(["input_button.bluetooth_appairer", "input_number.volume_tele", "light.salon"]);
  const reach = deviceReach(tablet, shown);

  it("a button placed in its view: pressed (the owner chose to put it there)", () => {
    expect(reach.mayCall("input_button.press", ["input_button.bluetooth_appairer"])).toBe(true);
  });
  it("a button not in its view: refused", () => {
    expect(reach.mayCall("input_button.press", ["input_button.portail"])).toBe(false);
  });
  it("the TV volume placed in its view: set", () => {
    expect(reach.mayCall("input_number.set_value", ["input_number.volume_tele"])).toBe(true);
  });
  it("never a press on something that is not a button, never a bare press", () => {
    expect(reach.mayCall("input_button.press", ["light.salon"])).toBe(false);
    expect(reach.mayCall("input_button.press", [])).toBe(false);
  });
  it("a device without views (the car) still never presses a button", () => {
    expect(deviceReach(car, undefined).mayCall("input_button.press", ["input_button.bluetooth_appairer"])).toBe(false);
  });
  it("a select in its view: only a vacuum's cleaning mode, never another select", () => {
    const withSelects = deviceReach(tablet, new Set(["select.robot_cleaning_mode", "select.chauffage_mode"]));
    expect(withSelects.mayCall("select.select_option", ["select.robot_cleaning_mode"])).toBe(true);
    expect(withSelects.mayCall("select.select_option", ["select.chauffage_mode"])).toBe(false);
    expect(withSelects.mayCall("select.select_option", ["select.robot_cleaning_mode", "select.chauffage_mode"])).toBe(false);
  });
});
