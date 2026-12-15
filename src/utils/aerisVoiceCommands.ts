export type AerisCommandType =
  | "come_here"
  | "move_left"
  | "move_right"
  | "move_up"
  | "move_down"
  | "follow_me"
  | "stay_here"
  | "come_closer"
  | "move_away"
  | "rotate_cw"
  | "rotate_ccw"
  | "orbit_on"
  | "orbit_off"
  | "stop"
  | "reset";

export type AppVoiceCommandType = "hey_aether" | "hey_aeris";

export type ParsedVoiceCommand =
  | { kind: "spatial"; command: AerisCommandType }
  | { kind: "app"; command: AppVoiceCommandType; arg?: string };

export interface AerisSpatialState {
  offsetX: number;
  offsetY: number;
  zoom: number;
  followMode: boolean;
  lockedStay: boolean;
  orbitAuto: boolean;
  rotYDeg: number;
  rotXDeg: number;
  lastCommand?: string;
}

export const DEFAULT_AERIS_SPATIAL_STATE: AerisSpatialState = {
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
  followMode: false,
  lockedStay: false,
  orbitAuto: false,
  rotYDeg: 0,
  rotXDeg: 0,
};

export function parseAerisVoiceCommand(rawText: string): AerisCommandType | null {
  const lower = rawText.trim().toLowerCase();
  if (!lower) return null;

  if (
    /\b(return to original position|original position|reset position|return to center|return to the center|center yourself|back to center)\b/.test(
      lower
    )
  ) {
    return "reset";
  }
  if (/\b(come here|come center|move to center|aaja|idhar aao)\b/.test(lower)) {
    return "come_here";
  }
  if (/\b(move left|go left|step left|left side)\b/.test(lower)) {
    return "move_left";
  }
  if (/\b(move right|go right|step right|right side)\b/.test(lower)) {
    return "move_right";
  }
  if (/\b(move up|go up|step up|upar)\b/.test(lower)) {
    return "move_up";
  }
  if (/\b(move down|go down|step down|neeche)\b/.test(lower)) {
    return "move_down";
  }
  if (/\b(follow me|track me|follow my voice|follow pointer|mere saath)\b/.test(lower)) {
    return "follow_me";
  }
  if (/\b(stay here|stay there|hold position|lock position|yahin ruko)\b/.test(lower)) {
    return "stay_here";
  }
  if (/\b(come closer|move closer|zoom in|paas aao)\b/.test(lower)) {
    return "come_closer";
  }
  if (/\b(move away|step back|move back|zoom out|door jao)\b/.test(lower)) {
    return "move_away";
  }
  if (/\b(rotate counter|rotate left|counterclockwise|anticlockwise|ghoomo ulta)\b/.test(lower)) {
    return "rotate_ccw";
  }
  if (/\b(stop orbit|stop spinning|pause orbit)\b/.test(lower)) {
    return "orbit_off";
  }
  if (/\b(auto orbit|circle orbit|start orbit|spin continuously|orbit around)\b/.test(lower)) {
    return "orbit_on";
  }
  if (/\b(rotate|spin|turn around|ghoomo)\b/.test(lower)) {
    return "rotate_cw";
  }
  if (
    /^(?:aeris\s+|aether\s+)?stop[!.\s]*$/i.test(lower) ||
    /\b(stop following|stop moving|freeze)\b/.test(lower)
  ) {
    return "stop";
  }
  return null;
}

export function classifyVoiceCommand(rawText: string): ParsedVoiceCommand | null {
  const clean = rawText.trim();
  const lower = clean.toLowerCase();
  if (!lower) return null;

  if (/^(hey|hi|hello|yo)\s+aether[!.\s]*$/i.test(lower) || /\bwake aether\b/.test(lower)) {
    return { kind: "app", command: "hey_aether" };
  }
  if (/^(hey|hi|hello|yo)\s+aeris[!.\s]*$/i.test(lower) || /\bwake aeris\b/.test(lower)) {
    return { kind: "app", command: "hey_aeris" };
  }

  const spatial = parseAerisVoiceCommand(clean);
  if (spatial) {
    return { kind: "spatial", command: spatial };
  }
  return null;
}

export function applyAerisCommand(
  prev: AerisSpatialState,
  command: AerisCommandType
): AerisSpatialState {
  switch (command) {
    case "come_here":
      return {
        ...prev,
        offsetX: 0,
        offsetY: 0,
        zoom: Math.max(prev.zoom, 1.15),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved to center",
      };
    case "move_left":
      return {
        ...prev,
        offsetX: Math.max(-140, prev.offsetX - 55),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved left",
      };
    case "move_right":
      return {
        ...prev,
        offsetX: Math.min(140, prev.offsetX + 55),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved right",
      };
    case "move_up":
      return {
        ...prev,
        offsetY: Math.max(-75, prev.offsetY - 35),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved up",
      };
    case "move_down":
      return {
        ...prev,
        offsetY: Math.min(75, prev.offsetY + 35),
        followMode: false,
        lockedStay: false,
        lastCommand: "Moved down",
      };
    case "follow_me":
      return {
        ...prev,
        followMode: true,
        lockedStay: false,
        lastCommand: "Following voice / pointer",
      };
    case "stay_here":
      return {
        ...prev,
        followMode: false,
        lockedStay: true,
        orbitAuto: false,
        lastCommand: "Position locked",
      };
    case "come_closer":
      return {
        ...prev,
        zoom: Math.min(2.15, Number((prev.zoom + 0.25).toFixed(2))),
        lastCommand: "Moved closer",
      };
    case "move_away":
      return {
        ...prev,
        zoom: Math.max(0.65, Number((prev.zoom - 0.25).toFixed(2))),
        lastCommand: "Moved away",
      };
    case "rotate_cw":
      return {
        ...prev,
        rotYDeg: (prev.rotYDeg + 45) % 360,
        lastCommand: "Rotated clockwise",
      };
    case "rotate_ccw":
      return {
        ...prev,
        rotYDeg: (prev.rotYDeg - 45 + 360) % 360,
        lastCommand: "Rotated counterclockwise",
      };
    case "orbit_on":
      return {
        ...prev,
        orbitAuto: true,
        lockedStay: false,
        lastCommand: "Auto circular orbit enabled",
      };
    case "orbit_off":
      return {
        ...prev,
        orbitAuto: false,
        lastCommand: "Auto circular orbit paused",
      };
    case "stop":
      return {
        ...prev,
        followMode: false,
        lockedStay: true,
        orbitAuto: false,
        lastCommand: "Stopped & locked",
      };
    case "reset":
      return {
        ...DEFAULT_AERIS_SPATIAL_STATE,
        lastCommand: "Returned to center",
      };
  }
}
