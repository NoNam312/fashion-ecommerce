# Skeleton

One skeleton is shared by the avatar and every garment. The source of truth is `src/fitroom/skeleton.ts`. Renaming a bone after garments exist means re-exporting all of them.

- Metres, Y up in the GLB, facing +Z. The character's left is +X.
- Rest pose is an A-pose, arms about 45° down.
- Names are lowercase with underscores and end in `_l` or `_r`. Blender's mirror tools understand this, and `GLTFLoader` leaves it unchanged.
- Joint positions belong to the stand-in and may move when the real avatar is made. Names and parents should not.
- Bone rotations at rest may differ once exported from Blender, so animation code must work relative to the rest pose.

```
root
└ hips
  ├ spine
  │ └ chest
  │   ├ neck
  │   │ └ head
  │   └ shoulder_l/r
  │     └ upper_arm_l/r
  │       └ forearm_l/r
  │         └ hand_l/r
  │           ├ fingers_l/r
  │           └ thumb_l/r
  └ thigh_l/r
    └ calf_l/r
      └ foot_l/r
        └ toes_l/r
```

26 bones. Fingers move together as a mitten, which is enough for small hand movement.

**Body regions a garment can hide:** `torso`, `upper_arms`, `forearms`, `hips`, `thighs`, `calves`, `feet`.
