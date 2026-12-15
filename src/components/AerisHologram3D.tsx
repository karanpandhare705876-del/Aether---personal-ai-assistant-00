import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";
import { AetherActivityState } from "../types/aether";
import { AerisSpatialState } from "../utils/aerisVoiceCommands";
import { StoredAerisModel, StoredCoreVisual } from "../utils/assetStorage";

interface AerisHologram3DProps {
  variant?: "aether" | "aeris";
  activity: AetherActivityState;
  speechAmplitude: number;
  aerisState: AerisSpatialState;
  autoOrbit: boolean;
  resetSignal?: number;
  customModel: StoredAerisModel | null;
  customCoreVisual?: StoredCoreVisual | null;
  onModelStatusChange?: (status: {
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }) => void;
}

interface ProceduralRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  aetherHolonGroup: THREE.Group;
  aetherHolonRings: THREE.Mesh[];
  aetherCrystal: THREE.Mesh;
  headGroup: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  mouthMesh: THREE.Mesh;
  haloGroup: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  hairBackGroup: THREE.Group;
  crystalRingGroup: THREE.Group;
  hologramUniforms: Array<{ value: number }>;
  particlePoints: THREE.Points;
  coreGroup: THREE.Group;
  coreRings: THREE.Mesh[];
  coreInnerOrb: THREE.Mesh;
  coreShellMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
}

function applyHologramShaderEffect(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  uniformTargets: Array<{ value: number }>,
  tintHex = 0x38bdf8,
  rimStrength = 0.72
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHoloTime = { value: 0 };
    shader.uniforms.uHoloAmp = { value: 0 };
    shader.uniforms.uHoloTint = { value: new THREE.Color(tintHex) };
    shader.uniforms.uRimStrength = { value: rimStrength };

    uniformTargets.push(shader.uniforms.uHoloTime);
    uniformTargets.push(shader.uniforms.uHoloAmp);

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>
      varying vec3 vHoloWorldPos;
      varying vec3 vHoloWorldNormal;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vHoloWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vHoloWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
      uniform float uHoloTime;
      uniform float uHoloAmp;
      uniform vec3 uHoloTint;
      uniform float uRimStrength;
      varying vec3 vHoloWorldPos;
      varying vec3 vHoloWorldNormal;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      vec3 holoViewDir = normalize(cameraPosition - vHoloWorldPos);
      float fresnel = pow(1.0 - clamp(abs(dot(holoViewDir, normalize(vHoloWorldNormal))), 0.0, 1.0), 2.4);
      float scan = 0.88 + 0.12 * sin(vHoloWorldPos.y * 46.0 - uHoloTime * 5.2);
      float pulse = 1.0 + uHoloAmp * 0.55;
      gl_FragColor.rgb += uHoloTint * fresnel * uRimStrength * pulse;
      gl_FragColor.rgb *= mix(0.95, 1.06, scan);
      #include <dithering_fragment>
      `
    );
  };
  mat.customProgramCacheKey = () => `aeris-holo-${tintHex}-${rimStrength}`;
}

function createFeatherMesh(
  length: number,
  width: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(width * 0.55, length * 0.35, width * 0.25, length * 0.82);
  shape.lineTo(0, length);
  shape.lineTo(-width * 0.25, length * 0.82);
  shape.quadraticCurveTo(-width * 0.55, length * 0.35, 0, 0);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geom.translate(0, 0, -0.006);
  return new THREE.Mesh(geom, mat);
}

function buildProceduralAerisScene(): ProceduralRig {
  const root = new THREE.Group();
  const hologramUniforms: Array<{ value: number }> = [];

  // Shared calibrated PBR holographic materials (preserving AERIS silver/obsidian/sapphire palette)
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2ff,
    roughness: 0.38,
    metalness: 0.08,
    emissive: 0x0c2444,
    emissiveIntensity: 0.42,
  });
  applyHologramShaderEffect(skinMat, hologramUniforms, 0x7dd3fc, 0.45);

  const silverHairMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.28,
    metalness: 0.28,
    emissive: 0x1e3a8a,
    emissiveIntensity: 0.35,
  });
  applyHologramShaderEffect(silverHairMat, hologramUniforms, 0x93c5fd, 0.58);

  const obsidianHairMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.32,
    metalness: 0.38,
    emissive: 0x0f172a,
    emissiveIntensity: 0.3,
  });
  applyHologramShaderEffect(obsidianHairMat, hologramUniforms, 0x38bdf8, 0.65);

  const dressDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d1a,
    roughness: 0.26,
    metalness: 0.52,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    emissive: 0x082f49,
    emissiveIntensity: 0.32,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(dressDarkMat, hologramUniforms, 0x38bdf8, 0.78);

  const dressTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc7d2fe,
    roughness: 0.22,
    metalness: 0.65,
    transparent: true,
    opacity: 0.88,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.4,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(dressTrimMat, hologramUniforms, 0xbae6fd, 0.82);

  const sapphireMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.15,
    roughness: 0.08,
    metalness: 0.2,
    transmission: 0.35,
    thickness: 0.4,
  });

  const featherMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.28,
    metalness: 0.18,
    transparent: true,
    opacity: 0.9,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.36,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(featherMat, hologramUniforms, 0x7dd3fc, 0.88);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd });

  // 1. Integrated AETHER Core Projector Base (always visible beneath & around AERIS from 360°)
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, -1.08, 0);

  const coreOrbGeo = new THREE.SphereGeometry(0.24, 32, 32);
  const coreOrbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.2,
    roughness: 0.1,
    metalness: 0.1,
  });
  const coreInnerOrb = new THREE.Mesh(coreOrbGeo, coreOrbMat);
  coreGroup.add(coreInnerOrb);

  // Outer energy shell around the Core orb
  const shellGeo = new THREE.SphereGeometry(0.32, 24, 24);
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
    wireframe: true,
  });
  const coreShellMesh = new THREE.Mesh(shellGeo, shellMat);
  coreGroup.add(coreShellMesh);

  const coreRings: THREE.Mesh[] = [];
  const ringConfigs = [
    { radius: 0.56, tube: 0.012, color: 0xffffff, opacity: 0.9, tiltX: Math.PI / 2, tiltZ: 0 },
    { radius: 0.82, tube: 0.011, color: 0x38bdf8, opacity: 0.82, tiltX: Math.PI / 2 + 0.06, tiltZ: 0.08 },
    { radius: 1.08, tube: 0.009, color: 0x60a5fa, opacity: 0.65, tiltX: Math.PI / 2 - 0.05, tiltZ: -0.06 },
    { radius: 1.34, tube: 0.008, color: 0xbae6fd, opacity: 0.45, tiltX: Math.PI / 2, tiltZ: 0.04 },
  ];
  for (const cfg of ringConfigs) {
    const rGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 14, 96);
    const rMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: cfg.opacity,
    });
    const ring = new THREE.Mesh(rGeo, rMat);
    ring.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    coreGroup.add(ring);
    coreRings.push(ring);
  }

  // Holographic upward projection cone linking AETHER Core to AERIS
  const beamGeo = new THREE.CylinderGeometry(0.85, 0.34, 2.25, 36, 1, true);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0x38bdf8) },
      uIntensity: { value: 0.34 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uColor;
      uniform float uIntensity;
      void main() {
        float fade = pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.14, vUv.y);
        float alpha = fade * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.y = 1.08;
  coreGroup.add(beamMesh);
  root.add(coreGroup);

  // 2. AERIS Humanoid Hologram Body Group
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, -0.04, 0);

  // Legs & sculpted sapphire-trimmed boots
  for (const side of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.115, -0.44, side === 1 ? 0.04 : -0.03);
    legGroup.rotation.z = side * -0.04;

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.068, 0.3, 8, 16),
      skinMat
    );
    thigh.position.y = 0.02;
    legGroup.add(thigh);

    const boot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.045, 0.42, 16),
      dressDarkMat
    );
    boot.position.y = -0.34;
    legGroup.add(boot);

    const bootGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.028, 0),
      sapphireMat
    );
    bootGem.position.set(0, -0.22, 0.062);
    legGroup.add(bootGem);

    bodyGroup.add(legGroup);
  }

  // Torso & Futuristic Dress Corset + Layered Flared Skirt
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.16, 20),
    dressDarkMat
  );
  pelvis.position.y = -0.2;
  bodyGroup.add(pelvis);

  // Layered pleated gothic-holographic skirt & trailing back train
  const outerSkirt = new THREE.Mesh(
    new THREE.ConeGeometry(0.46, 0.62, 28, 1, true),
    dressDarkMat
  );
  outerSkirt.position.set(0, -0.43, -0.02);
  bodyGroup.add(outerSkirt);

  const laceUnderSkirt = new THREE.Mesh(
    new THREE.ConeGeometry(0.52, 0.68, 28, 1, true),
    dressTrimMat
  );
  laceUnderSkirt.position.set(0, -0.47, -0.03);
  bodyGroup.add(laceUnderSkirt);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.115, 0.36, 20),
    dressDarkMat
  );
  torso.position.y = 0.06;
  bodyGroup.add(torso);

  const chestGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.045, 0),
    sapphireMat
  );
  chestGem.scale.set(0.85, 1.35, 0.65);
  chestGem.position.set(0, 0.14, 0.14);
  bodyGroup.add(chestGem);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.056, 0.12, 14),
    skinMat
  );
  neck.position.y = 0.28;
  bodyGroup.add(neck);

  // 3. Head, Eyes, Mouth & Dual-Tone Hair + Tiara + Halo
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.45, 0);

  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 24, 24),
    skinMat
  );
  cranium.scale.set(0.95, 1.06, 0.94);
  headGroup.add(cranium);

  // Eyes & lip-sync visor strip
  const leftEye = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 12, 12),
    eyeMat
  );
  leftEye.scale.set(1.15, 1.25, 0.55);
  leftEye.position.set(-0.056, 0.01, 0.136);
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 12, 12),
    eyeMat
  );
  rightEye.scale.set(1.15, 1.25, 0.55);
  rightEye.position.set(0.056, 0.01, 0.136);
  headGroup.add(rightEye);

  const mouthMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.008, 0.032, 6, 10),
    mouthMat
  );
  mouthMesh.rotation.z = Math.PI / 2;
  mouthMesh.position.set(0, -0.068, 0.14);
  headGroup.add(mouthMesh);

  // Split Silver-White (left) & Midnight-Black (right) Hair Locks
  const hairCapLeft = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 20, 20, Math.PI * 0.5, Math.PI),
    silverHairMat
  );
  hairCapLeft.position.set(-0.006, 0.022, -0.005);
  headGroup.add(hairCapLeft);

  const hairCapRight = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 20, 20, -Math.PI * 0.5, Math.PI),
    obsidianHairMat
  );
  hairCapRight.position.set(0.006, 0.022, -0.005);
  headGroup.add(hairCapRight);

  const hairBackGroup = new THREE.Group();
  hairBackGroup.position.set(0, 0.04, -0.1);
  for (let i = -3; i <= 3; i++) {
    const isLeftSide = i < 0;
    const strand = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.72 - Math.abs(i) * 0.05, 10),
      isLeftSide ? silverHairMat : i === 0 ? silverHairMat : obsidianHairMat
    );
    strand.rotation.z = i * 0.09;
    strand.rotation.x = Math.PI + 0.14;
    strand.position.set(i * 0.055, -0.28, -0.04);
    hairBackGroup.add(strand);
  }
  headGroup.add(hairBackGroup);

  // Sapphire Crown Tiara
  for (let i = -2; i <= 2; i++) {
    const spike = new THREE.Mesh(
      new THREE.OctahedronGeometry(i === 0 ? 0.034 : 0.022, 0),
      sapphireMat
    );
    spike.scale.set(0.7, 1.5, 0.6);
    const angle = i * 0.36;
    spike.position.set(Math.sin(angle) * 0.16, 0.145, Math.cos(angle) * 0.14);
    headGroup.add(spike);
  }

  // Floating Concentric Angelic Halo + Center Diamond
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.33, -0.01);
  haloGroup.rotation.x = 0.18;
  const haloOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.27, 0.01, 12, 64),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd })
  );
  haloOuter.rotation.x = Math.PI / 2;
  haloGroup.add(haloOuter);
  const haloInner = new THREE.Mesh(
    new THREE.TorusGeometry(0.21, 0.007, 12, 48),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  haloInner.rotation.x = Math.PI / 2;
  haloGroup.add(haloInner);
  const haloGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.045, 0),
    sapphireMat
  );
  haloGem.position.set(0, 0, 0.27);
  haloGroup.add(haloGem);
  headGroup.add(haloGroup);

  bodyGroup.add(headGroup);

  // 4. Articulated Arms (graceful right-hand poise & left-hand greeting lift)
  const buildArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.19, 0.21, 0);
    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.038, 0.22, 8, 12),
      skinMat
    );
    upper.position.y = -0.13;
    armPivot.add(upper);

    const sleeve = new THREE.Mesh(
      new THREE.ConeGeometry(0.072, 0.15, 14, 1, true),
      dressDarkMat
    );
    sleeve.position.y = -0.07;
    armPivot.add(sleeve);

    const forePivot = new THREE.Group();
    forePivot.position.set(0, -0.26, 0);
    forePivot.rotation.x = side === 1 ? -0.95 : -0.35;
    forePivot.rotation.z = side === 1 ? 0.28 : -0.12;

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.032, 0.2, 8, 12),
      skinMat
    );
    forearm.position.y = -0.11;
    forePivot.add(forearm);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 10, 10),
      skinMat
    );
    hand.scale.set(0.85, 1.3, 0.65);
    hand.position.y = -0.23;
    forePivot.add(hand);

    armPivot.add(forePivot);
    armPivot.rotation.z = side * 0.22;
    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyGroup.add(leftArm);
  bodyGroup.add(rightArm);

  // 5. Twin Multi-Feathered 3D Angelic Wings with Hanging Sapphire Drops
  const buildWing = (side: -1 | 1): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.1, 0.18, -0.13);
    wing.rotation.y = side * -0.26;

    const primaryCount = 9;
    for (let i = 0; i < primaryCount; i++) {
      const t = i / (primaryCount - 1);
      const len = 0.72 + Math.sin(t * Math.PI * 0.85) * 0.56;
      const feather = createFeatherMesh(len, 0.13, featherMat);
      feather.position.set(side * (0.08 + t * 0.34), 0.12 - t * 0.24, -t * 0.04);
      feather.rotation.z = side * (-0.52 - t * 1.15);
      feather.rotation.y = side * 0.18;
      wing.add(feather);
    }

    const secondaryCount = 7;
    for (let j = 0; j < secondaryCount; j++) {
      const t = j / (secondaryCount - 1);
      const len = 0.44 + (1 - t) * 0.22;
      const feather = createFeatherMesh(len, 0.1, dressTrimMat);
      feather.position.set(side * (0.06 + t * 0.22), 0.02 - t * 0.2, 0.03);
      feather.rotation.z = side * (-0.75 - t * 1.1);
      wing.add(feather);
    }

    // Hanging sapphire crystals along wing arc
    for (let k = 0; k < 3; k++) {
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.034, 0),
        sapphireMat
      );
      gem.scale.set(0.65, 1.4, 0.65);
      gem.position.set(side * (0.38 + k * 0.22), 0.16 - k * 0.18, 0.02);
      wing.add(gem);
    }

    return wing;
  };

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);
  bodyGroup.add(leftWing);
  bodyGroup.add(rightWing);

  root.add(bodyGroup);

  // 6. Orbiting Sapphire Crystal Shards around AERIS
  const crystalRingGroup = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const radius = 0.92 + (i % 2) * 0.22;
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.045 + (i % 3) * 0.015, 0),
      sapphireMat
    );
    shard.scale.set(0.55, 1.75, 0.55);
    shard.position.set(
      Math.cos(angle) * radius,
      -0.35 + ((i % 4) - 1.5) * 0.38,
      Math.sin(angle) * radius
    );
    shard.rotation.set(i * 0.4, angle, 0.25);
    crystalRingGroup.add(shard);
  }
  root.add(crystalRingGroup);

  // 7. Ascending Holographic Energy Motes (Points)
  const particleCount = 120;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const a = (i / particleCount) * Math.PI * 10;
    const r = 0.35 + ((i * 37) % 100) / 100 * 1.05;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = -1.05 + ((i * 53) % 100) / 100 * 2.15;
    positions[i * 3 + 2] = Math.sin(a) * r;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0x7dd3fc,
    size: 0.028,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particlePoints = new THREE.Points(pGeo, pMat);
  root.add(particlePoints);

  // 8. AETHER 3D Hologram Sentinel & Armillary Gyro-Core (displayed when variant === "aether")
  const aetherHolonGroup = new THREE.Group();
  aetherHolonGroup.position.set(0, 0.22, 0);

  const aetherCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.36, 0),
    sapphireMat
  );
  aetherCrystal.scale.set(0.88, 1.25, 0.88);
  aetherHolonGroup.add(aetherCrystal);

  const aetherCoreWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.56, 1),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.32,
    })
  );
  aetherHolonGroup.add(aetherCoreWire);

  const aetherHolonRings: THREE.Mesh[] = [];
  const aetherRingSpecs = [
    { r: 0.72, tube: 0.011, color: 0xe0f2fe, rx: 0.55, ry: 0.35 },
    { r: 0.88, tube: 0.009, color: 0x38bdf8, rx: -0.75, ry: 0.85 },
    { r: 1.04, tube: 0.008, color: 0x60a5fa, rx: 1.05, ry: -0.45 },
  ];
  for (const spec of aetherRingSpecs) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(spec.r, spec.tube, 12, 84),
      new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.78,
      })
    );
    mesh.rotation.set(spec.rx, spec.ry, 0);
    aetherHolonGroup.add(mesh);
    aetherHolonRings.push(mesh);
  }
  aetherHolonGroup.visible = false;
  root.add(aetherHolonGroup);

  return {
    root,
    bodyGroup,
    aetherHolonGroup,
    aetherHolonRings,
    aetherCrystal,
    headGroup,
    leftEye,
    rightEye,
    mouthMesh,
    haloGroup,
    leftWing,
    rightWing,
    leftArm,
    rightArm,
    hairBackGroup,
    crystalRingGroup,
    hologramUniforms,
    particlePoints,
    coreGroup,
    coreRings,
    coreInnerOrb,
    coreShellMesh,
    beamMesh,
  };
}

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

function fitObjectIntoBounds(
  obj: THREE.Object3D,
  maxHeight: number,
  maxHorizSpan: number,
  groundY: number | null
): void {
  obj.position.set(0, 0, 0);
  obj.scale.setScalar(1);
  obj.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scaleY = size.y > 0.001 ? maxHeight / size.y : 1;
  const horiz = Math.max(size.x, size.z, 0.001);
  const scaleH = maxHorizSpan / horiz;
  const uniformScale = Math.min(scaleY, scaleH);
  obj.scale.setScalar(uniformScale);
  obj.updateMatrixWorld(true);

  box.setFromObject(obj);
  box.getCenter(center);
  obj.position.x -= center.x;
  obj.position.z -= center.z;
  if (groundY === null) {
    obj.position.y -= center.y;
  } else {
    obj.position.y += groundY - box.min.y;
  }
  obj.updateMatrixWorld(true);
}

export const AerisHologram3D: React.FC<AerisHologram3DProps> = ({
  variant = "aeris",
  activity,
  speechAmplitude,
  aerisState,
  autoOrbit,
  resetSignal = 0,
  customModel,
  customCoreVisual = null,
  onModelStatusChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const livePropsRef = useRef({
    variant,
    activity,
    speechAmplitude,
    aerisState,
    autoOrbit,
    resetSignal,
  });
  livePropsRef.current = {
    variant,
    activity,
    speechAmplitude,
    aerisState,
    autoOrbit,
    resetSignal,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // Renderer initialization with WebGL & software GL check
    let renderer: THREE.WebGLRenderer;
    try {
      const probeCanvas = document.createElement("canvas");
      const probeGl =
        probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
      let isSoftwareGl = false;
      if (probeGl) {
        const dbg = probeGl.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const rStr = String(
            probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ""
          ).toLowerCase();
          isSoftwareGl = /swiftshader|llvmpipe|software|mesa/.test(rStr);
        }
      }

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
    } catch {
      onModelStatusChange?.({
        loadedType: "procedural",
        modelName: "AERIS Hologram",
        error: "WebGL renderer unavailable on this device.",
      });
      return;
    }

    const canvas = renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    container.innerHTML = "";
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    const scene = new THREE.Scene();

    // Environment & Three-point studio + core projector lighting
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(280, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    const initAspect = width / height;
    const baseCamZ = initAspect < 1 ? Math.min(5.35, 3.85 + (1 - initAspect) * 2.65) : 3.7;
    const camera = new THREE.PerspectiveCamera(40, initAspect, 0.1, 45);
    camera.position.set(0, 0.14, baseCamZ);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.0);
    keyLight.position.set(2.8, 3.4, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    fillLight.position.set(-3.0, 1.2, 2.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.8);
    rimLight.position.set(0.2, 2.5, -3.5);
    scene.add(rimLight);

    const projectorLight = new THREE.PointLight(0x38bdf8, 2.8, 6.0);
    projectorLight.position.set(0, -1.05, 0);
    scene.add(projectorLight);

    // Build integrated AETHER Core + Procedural AERIS Hologram + AETHER Sentinel Core Hologram
    const proceduralRig = buildProceduralAerisScene();
    scene.add(proceduralRig.root);

    // Custom Core mount group inside coreGroup
    const customCoreGroup = new THREE.Group();
    proceduralRig.coreGroup.add(customCoreGroup);

    const loadCustomCoreIntoScene = async (coreData: StoredCoreVisual | null) => {
      while (customCoreGroup.children.length > 0) {
        const child = customCoreGroup.children[0];
        customCoreGroup.remove(child);
        disposeObjectTree(child);
      }
      proceduralRig.coreInnerOrb.visible = true;
      proceduralRig.coreShellMesh.visible = true;

      if (!coreData) return;

      try {
        if (coreData.format === "image" && coreData.dataUrl) {
          const tex = await new THREE.TextureLoader().loadAsync(coreData.dataUrl);
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          const img = tex.image as { width?: number; height?: number } | undefined;
          const aspect =
            img && img.width && img.height ? img.width / img.height : 1;

          const discMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
              uMap: { value: tex },
              uAspect: { value: aspect },
            },
            vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              uniform float uAspect;
              varying vec2 vUv;
              void main() {
                vec2 centered = vUv - 0.5;
                float dist = length(centered) * 2.0;
                float mask = 1.0 - smoothstep(0.72, 1.0, dist);
                vec2 texUv = centered;
                if (uAspect > 1.0) texUv.x /= uAspect;
                else texUv.y *= uAspect;
                vec4 col = texture2D(uMap, texUv + 0.5);
                float rim = smoothstep(0.65, 0.92, dist) * (1.0 - smoothstep(0.92, 1.0, dist));
                vec3 finalCol = col.rgb + vec3(0.22, 0.74, 0.98) * rim * 0.75;
                gl_FragColor = vec4(finalCol, col.a * mask);
              }
            `,
          });

          const discPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), discMat);
          discPlane.rotation.x = -0.18;
          customCoreGroup.add(discPlane);
          proceduralRig.coreInnerOrb.visible = false;
        } else if (coreData.format === "glb" && coreData.buffer) {
          const loader = new GLTFLoader();
          const gltf = await loader.parseAsync(coreData.buffer.slice(0), "");
          if (disposed) return;
          const coreRoot = gltf.scene;
          fitObjectIntoBounds(coreRoot, 0.74, 0.74, null);
          customCoreGroup.add(coreRoot);
          proceduralRig.coreInnerOrb.visible = false;
          proceduralRig.coreShellMesh.visible = false;
        }
      } catch {
        proceduralRig.coreInnerOrb.visible = true;
        proceduralRig.coreShellMesh.visible = true;
      }
    };

    void loadCustomCoreIntoScene(customCoreVisual);

    // Optional uploaded .vrm / .glb / image hologram mount group (auto-fitted cleanly above Core)
    const externalGroup = new THREE.Group();
    proceduralRig.root.add(externalGroup);
    let activeVrm: VRM | null = null;
    let activeMixer: THREE.AnimationMixer | null = null;
    let loadedKind: "procedural" | "vrm" | "glb" | "image" = "procedural";

    const loadExternalModel = async (modelData: StoredAerisModel | null) => {
      if (activeMixer) {
        activeMixer.stopAllAction();
        activeMixer = null;
      }
      if (activeVrm) {
        VRMUtils.deepDispose(activeVrm.scene);
        activeVrm = null;
      }
      while (externalGroup.children.length > 0) {
        const child = externalGroup.children[0];
        externalGroup.remove(child);
        disposeObjectTree(child);
      }

      const activeVariant = livePropsRef.current.variant;
      if (!modelData) {
        proceduralRig.bodyGroup.visible = activeVariant === "aeris";
        proceduralRig.aetherHolonGroup.visible = activeVariant === "aether";
        loadedKind = "procedural";
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: activeVariant === "aether" ? "AETHER" : "AERIS",
        });
        return;
      }

      try {
        if (modelData.format === "image" && modelData.dataUrl) {
          // Project image as a real 3D translucent holographic plane inside the WebGL scene
          const tex = await new THREE.TextureLoader().loadAsync(modelData.dataUrl);
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          const img = tex.image as { width?: number; height?: number } | undefined;
          const aspect =
            img && img.width && img.height ? Math.max(0.45, Math.min(1.6, img.width / img.height)) : 0.78;
          const planeH = 1.68;
          const planeW = planeH * aspect;

          const holoImageMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
              uMap: { value: tex },
              uTime: { value: 0 },
              uAmp: { value: 0 },
            },
            vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              uniform float uTime;
              uniform float uAmp;
              varying vec2 vUv;
              void main() {
                vec4 texel = texture2D(uMap, vUv);
                float edgeX = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
                float edgeY = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
                float scan = 0.9 + 0.1 * sin(vUv.y * 95.0 - uTime * 5.0);
                vec3 holoGlow = mix(texel.rgb, vec3(0.35, 0.78, 1.0), 0.14 + uAmp * 0.2);
                gl_FragColor = vec4(holoGlow * scan, texel.a * edgeX * edgeY * 0.94);
              }
            `,
          });

          const holoGroup = new THREE.Group();
          const planeMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(planeW, planeH),
            holoImageMat
          );
          holoGroup.add(planeMesh);

          const frameRing = new THREE.Mesh(
            new THREE.TorusGeometry(Math.max(planeW, planeH) * 0.52, 0.009, 10, 72),
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.42,
            })
          );
          holoGroup.add(frameRing);

          fitObjectIntoBounds(
            holoGroup,
            1.78,
            1.5,
            activeVariant === "aether" ? -0.76 : -0.88
          );
          externalGroup.add(holoGroup);
          proceduralRig.bodyGroup.visible = false;
          proceduralRig.aetherHolonGroup.visible = false;
          loadedKind = "image";
          onModelStatusChange?.({
            loadedType: "image",
            modelName: modelData.name,
          });
          return;
        }

        if (!modelData.buffer) {
          throw new Error("Empty model payload.");
        }

        const loader = new GLTFLoader();
        loader.register((parser) => new VRMLoaderPlugin(parser));
        const gltf = await loader.parseAsync(modelData.buffer.slice(0), "");
        if (disposed) return;

        const vrm = gltf.userData.vrm as VRM | undefined;
        const modelRoot = vrm ? vrm.scene : gltf.scene;
        if (vrm) {
          VRMUtils.rotateVRM0(vrm);
        }

        // Auto-fit proportionally within X, Y, Z hologram boundaries above Core projector
        fitObjectIntoBounds(
          modelRoot,
          1.84,
          1.52,
          activeVariant === "aether" ? -0.76 : -0.9
        );

        modelRoot.traverse((node) => {
          const m = node as THREE.Mesh;
          if (m.isMesh && m.material) {
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if ("emissive" in mat && mat instanceof THREE.MeshStandardMaterial) {
                mat.emissive.lerp(new THREE.Color(0x0c4a6e), 0.16);
                mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 0, 0.2);
              }
            }
          }
        });

        externalGroup.add(modelRoot);
        proceduralRig.bodyGroup.visible = false;
        proceduralRig.aetherHolonGroup.visible = false;

        if (vrm) {
          activeVrm = vrm;
          loadedKind = "vrm";
          onModelStatusChange?.({
            loadedType: "vrm",
            modelName: modelData.name,
          });
        } else {
          if (gltf.animations && gltf.animations.length > 0) {
            activeMixer = new THREE.AnimationMixer(modelRoot);
            const action = activeMixer.clipAction(gltf.animations[0]);
            action.play();
          }
          loadedKind = "glb";
          onModelStatusChange?.({
            loadedType: "glb",
            modelName: modelData.name,
          });
        }
      } catch (err) {
        proceduralRig.bodyGroup.visible = livePropsRef.current.variant === "aeris";
        proceduralRig.aetherHolonGroup.visible = livePropsRef.current.variant === "aether";
        loadedKind = "procedural";
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: livePropsRef.current.variant === "aether" ? "AETHER" : "AERIS",
          error:
            err instanceof Error
              ? `Could not load ${modelData.name}: ${err.message}`
              : `Could not load ${modelData.name}.`,
        });
      }
    };

    void loadExternalModel(customModel);

    // 360° Touch & Mouse OrbitControls
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 2.05;
    controls.maxDistance = 7.2;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 2.08;
    controls.target.set(0, -0.08, 0);
    controls.update();
    controls.saveState();

    let isUserDragging = false;
    const onControlStart = () => {
      isUserDragging = true;
    };
    const onControlEnd = () => {
      isUserDragging = false;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    // ResizeObserver keeps projection crisp & unclipped on mobile portrait viewports
    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      const asp = w / h;
      camera.aspect = asp;
      if (!isUserDragging) {
        const dist = camera.position.length();
        const idealZ = asp < 1 ? Math.min(5.35, 3.85 + (1 - asp) * 2.65) : 3.7;
        if (Math.abs(dist - idealZ) < 1.35) {
          camera.position.setLength(idealZ);
        }
      }
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    handleResize();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;
    ro?.observe(container);

    // Pre-allocated animation state (zero per-frame allocations)
    const clock = new THREE.Clock();
    let smoothAmp = 0;
    let blinkTimer = 0;
    let voicePhase = 0;
    let currentRotOffset = 0;
    let currentZoomScale = 1;
    let lastResetSignal = livePropsRef.current.resetSignal;

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (document.visibilityState === "hidden") return;

      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const {
        variant: activeVariant,
        activity: act,
        speechAmplitude: ampRaw,
        aerisState: st,
        autoOrbit: orbitFlag,
        resetSignal: curResetSignal,
      } = livePropsRef.current;

      if (curResetSignal !== lastResetSignal) {
        lastResetSignal = curResetSignal;
        const asp = camera.aspect || 1;
        const resetZ = asp < 1 ? Math.min(5.35, 3.85 + (1 - asp) * 2.65) : 3.7;
        controls.reset();
        camera.position.set(0, 0.14, resetZ);
        controls.target.set(0, -0.08, 0);
        controls.update();
      }

      const targetAmp = act === "speaking" ? Math.max(ampRaw, 0.16) : ampRaw;
      smoothAmp = THREE.MathUtils.damp(smoothAmp, targetAmp, 12, delta);
      voicePhase += delta * (4 + smoothAmp * 14);

      // Update hologram shader uniforms
      for (let i = 0; i < proceduralRig.hologramUniforms.length; i += 2) {
        proceduralRig.hologramUniforms[i].value = elapsed;
        proceduralRig.hologramUniforms[i + 1].value = smoothAmp;
      }

      // Smoothly transition Core height & beam between AETHER (center Core) and AERIS (projector base)
      const hasCustomUploaded = loadedKind !== "procedural";
      const targetCoreY =
        activeVariant === "aether" && !hasCustomUploaded ? -0.18 : -1.08;
      proceduralRig.coreGroup.position.y = THREE.MathUtils.damp(
        proceduralRig.coreGroup.position.y,
        targetCoreY,
        6,
        delta
      );
      proceduralRig.beamMesh.visible = activeVariant === "aeris" || hasCustomUploaded;

      proceduralRig.bodyGroup.visible =
        !hasCustomUploaded && activeVariant === "aeris";
      proceduralRig.aetherHolonGroup.visible =
        !hasCustomUploaded && activeVariant === "aether";

      // Sync voice spatial commands smoothly without fighting user touch rotation
      const targetRotRad = THREE.MathUtils.degToRad(st.rotYDeg);
      currentRotOffset = THREE.MathUtils.damp(currentRotOffset, targetRotRad, 6, delta);

      const targetZoom = THREE.MathUtils.clamp(st.zoom, 0.72, 1.85);
      currentZoomScale = THREE.MathUtils.damp(currentZoomScale, targetZoom, 6, delta);

      const clampedX = THREE.MathUtils.clamp(st.offsetX / 240, -0.55, 0.55);
      const clampedY = THREE.MathUtils.clamp(-st.offsetY / 240, -0.3, 0.3);
      proceduralRig.root.position.x = THREE.MathUtils.damp(
        proceduralRig.root.position.x,
        clampedX,
        6,
        delta
      );
      proceduralRig.root.position.y = THREE.MathUtils.damp(
        proceduralRig.root.position.y,
        clampedY,
        6,
        delta
      );
      proceduralRig.root.scale.setScalar(currentZoomScale);

      // Circular 360° auto-orbit pauses cleanly whenever user drags
      controls.autoRotate = Boolean((orbitFlag || st.orbitAuto) && !st.lockedStay && !isUserDragging);
      controls.autoRotateSpeed = act === "thinking" ? 1.8 : 0.95;
      controls.update();

      // Core orbital projector rings & central orb response
      const ringSpeedMult =
        act === "thinking" ? 2.4 : act === "speaking" || act === "listening" ? 1.8 : 1.0;
      for (let i = 0; i < proceduralRig.coreRings.length; i++) {
        const ring = proceduralRig.coreRings[i];
        const dir = i % 2 === 0 ? 1 : -1;
        ring.rotation.z += delta * (0.35 + i * 0.14) * dir * ringSpeedMult;
      }
      const orbPulse = 1 + Math.sin(elapsed * 2.5) * 0.06 + smoothAmp * 0.25;
      proceduralRig.coreInnerOrb.scale.setScalar(orbPulse);
      customCoreGroup.rotation.y += delta * 0.35 * ringSpeedMult;
      projectorLight.intensity = 2.4 + smoothAmp * 2.2 + (act !== "idle" ? 0.6 : 0);

      // Orbiting sapphire crystal shards & rising particles
      proceduralRig.crystalRingGroup.rotation.y = elapsed * 0.28 + currentRotOffset;
      proceduralRig.crystalRingGroup.children.forEach((shard, idx) => {
        shard.rotation.y += delta * (0.7 + idx * 0.08);
        shard.position.y += Math.sin(elapsed * 1.8 + idx) * delta * 0.06;
      });
      proceduralRig.particlePoints.rotation.y = -elapsed * 0.14;

      // Animate active hologram (AETHER / AERIS procedural / VRM / GLB / Holographic Image)
      if (!hasCustomUploaded && activeVariant === "aether") {
        proceduralRig.aetherHolonGroup.rotation.y = elapsed * 0.24 + currentRotOffset;
        proceduralRig.aetherHolonGroup.position.y =
          0.18 + Math.sin(elapsed * 1.5) * 0.04 + smoothAmp * 0.03;
        proceduralRig.aetherCrystal.rotation.y = -elapsed * 0.75;
        proceduralRig.aetherCrystal.scale.setScalar(
          1 + Math.sin(elapsed * 3.0) * 0.05 + smoothAmp * 0.24
        );
        proceduralRig.aetherHolonRings.forEach((r, idx) => {
          const dir = idx % 2 === 0 ? 1 : -1;
          r.rotation.z += delta * (0.45 + idx * 0.18) * dir * ringSpeedMult;
          r.rotation.x += delta * 0.14 * dir;
        });
      } else if (!hasCustomUploaded && activeVariant === "aeris") {
        proceduralRig.bodyGroup.rotation.y = currentRotOffset;
        proceduralRig.bodyGroup.position.y =
          -0.04 + Math.sin(elapsed * 1.45) * 0.032 + smoothAmp * 0.02;

        // Wing breathing & expressive flutter
        const wingAngle = 0.07 * Math.sin(elapsed * 1.55) + smoothAmp * 0.1;
        proceduralRig.leftWing.rotation.y = 0.26 + wingAngle;
        proceduralRig.rightWing.rotation.y = -0.26 - wingAngle;

        // Gentle head, hair, halo (horizontal spin around Y), and gesture animation
        proceduralRig.headGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.07;
        proceduralRig.headGroup.rotation.x =
          Math.sin(elapsed * 1.1) * 0.035 - smoothAmp * 0.04;
        proceduralRig.haloGroup.rotation.y = elapsed * 0.65;
        proceduralRig.hairBackGroup.rotation.x = Math.sin(elapsed * 1.6) * 0.04;

        proceduralRig.rightArm.rotation.x =
          -0.08 + Math.sin(elapsed * 1.3) * 0.04 - smoothAmp * 0.12;
        proceduralRig.leftArm.rotation.x =
          0.04 + Math.cos(elapsed * 1.2) * 0.03;

        // Blink every ~3.4s + real-time speech lip sync
        blinkTimer += delta;
        const isBlinking = blinkTimer > 3.4 && blinkTimer < 3.56;
        if (blinkTimer >= 3.56) blinkTimer = 0;
        const eyeScaleY = isBlinking ? 0.12 : 1.25;
        proceduralRig.leftEye.scale.y = eyeScaleY;
        proceduralRig.rightEye.scale.y = eyeScaleY;

        const mouthOpen =
          smoothAmp > 0.03
            ? 0.45 + Math.abs(Math.sin(voicePhase)) * smoothAmp * 2.2
            : 0.45;
        proceduralRig.mouthMesh.scale.set(1, mouthOpen, 1);
      } else if (loadedKind === "image") {
        externalGroup.rotation.y = currentRotOffset;
        externalGroup.position.y = Math.sin(elapsed * 1.45) * 0.035 + smoothAmp * 0.02;
        externalGroup.traverse((child) => {
          const m = child as THREE.Mesh;
          if (m.isMesh && m.material instanceof THREE.ShaderMaterial) {
            if (m.material.uniforms.uTime) m.material.uniforms.uTime.value = elapsed;
            if (m.material.uniforms.uAmp) m.material.uniforms.uAmp.value = smoothAmp;
          }
        });
      } else if (activeVrm) {
        activeVrm.scene.rotation.y = currentRotOffset;
        const chest = activeVrm.humanoid?.getNormalizedBoneNode(
          VRMHumanBoneName.Chest
        );
        if (chest) {
          chest.rotation.x = Math.sin(elapsed * 1.6) * 0.025;
        }
        const head = activeVrm.humanoid?.getNormalizedBoneNode(
          VRMHumanBoneName.Head
        );
        if (head) {
          head.rotation.y = Math.sin(elapsed * 0.65) * 0.08;
          head.rotation.x = Math.sin(elapsed * 1.1) * 0.03;
        }
        blinkTimer += delta;
        const blinkWeight = blinkTimer > 3.4 && blinkTimer < 3.56 ? 1 : 0;
        if (blinkTimer >= 3.56) blinkTimer = 0;

        const em = activeVrm.expressionManager;
        if (em) {
          em.setValue(VRMExpressionPresetName.Blink, blinkWeight);
          const aa = smoothAmp > 0.03 ? Math.min(1, Math.abs(Math.sin(voicePhase)) * smoothAmp * 1.5) : 0;
          const oh = smoothAmp > 0.03 ? Math.min(0.6, Math.abs(Math.cos(voicePhase * 0.7)) * smoothAmp) : 0;
          em.setValue(VRMExpressionPresetName.Aa, aa);
          em.setValue(VRMExpressionPresetName.Ou, oh);
        }
        activeVrm.update(delta);
      } else if (activeMixer) {
        externalGroup.rotation.y = currentRotOffset;
        activeMixer.update(delta);
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
      ro?.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);

      if (activeMixer) activeMixer.stopAllAction();
      if (activeVrm) VRMUtils.deepDispose(activeVrm.scene);
      disposeObjectTree(customCoreGroup);
      disposeObjectTree(proceduralRig.root);
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [customModel, customCoreVisual]);

  return (
    <div className="relative h-full w-full select-none overflow-hidden">
      <div
        ref={mountRef}
        data-testid="aeris-hologram-3d-canvas"
        className="h-full w-full cursor-grab active:cursor-grabbing"
        style={{ touchAction: "none" }}
      />
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#02040a]/90 text-xs text-sky-200">
          Restoring 3D hologram context...
        </div>
      )}
    </div>
  );
};
