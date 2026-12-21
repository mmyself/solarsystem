import * as THREE from 'three';
import { DUSTUPS_TEXAS_LOCATION, computeLocalEnuFrame } from '../astronomy/groundObserver.ts';
import { landmarkApproachEyeMeters } from '../controls/flightMath.ts';

// Hudspeth CAD Parcels 105692 + 53054, union simplified by ~2.5 m.
// Keep both sides of the road corridor; the cadastral map is not a survey.
const rings = [
  [
    [-105.1027933, 30.8108241], [-105.1028582, 30.8182582], [-105.0886073, 30.8183293],
    [-105.0889336, 30.8162556], [-105.0887535, 30.8156356], [-105.0885476, 30.8151388],
    [-105.0885727, 30.8147762], [-105.0883755, 30.8144966], [-105.0882543, 30.8141548],
    [-105.0883038, 30.8135629], [-105.0882809, 30.8128766], [-105.0884295, 30.8122534],
    [-105.0885702, 30.8119478], [-105.0888266, 30.8116142], [-105.0893453, 30.8111293],
    [-105.0895435, 30.8108747],
  ],
  [
    [-105.0894399, 30.8108751], [-105.0887649, 30.8115471], [-105.0884855, 30.8119097],
    [-105.0883378, 30.81223], [-105.0881856, 30.8128694], [-105.0882083, 30.8135597],
    [-105.0881624, 30.8141819], [-105.0882877, 30.814529], [-105.0884817, 30.8148012],
    [-105.0884545, 30.8151576], [-105.0886629, 30.8156617], [-105.0888381, 30.8162569],
    [-105.0885111, 30.8183298], [-105.0858972, 30.8183426], [-105.0858829, 30.8108885],
  ],
];
const { latDeg, lonDeg } = DUSTUPS_TEXAS_LOCATION;
const metresPerDegree = 6_371_000 * Math.PI / 180;
export const dustupsBoundary = rings.map(ring => ring.map(([lon, lat]) => new THREE.Vector3(
  (lon - lonDeg) * metresPerDegree * Math.cos(THREE.MathUtils.degToRad(latDeg)),
  0,
  (latDeg - lat) * metresPerDegree
)));

export function projectDustupsBoundary(camera: THREE.PerspectiveCamera, earth: THREE.Quaternion, radius: number) {
  const enu = computeLocalEnuFrame(latDeg, lonDeg, earth);
  const eye = landmarkApproachEyeMeters(camera.position, enu.up, radius, new THREE.Vector3());
  const altitude = eye.dot(enu.up);
  const alpha = THREE.MathUtils.smoothstep(altitude, 800, 1550)
    * (1 - THREE.MathUtils.smoothstep(altitude, 7500, 12000));
  if (!alpha || eye.length() > 18000) return null;

  // Project relative to the eye in metres, not orbital units (the two cameras have different near planes).
  const inverse = camera.quaternion.clone().invert();
  const p = new THREE.Vector3();
  let path = '';
  for (const ring of dustupsBoundary) {
    for (const [i, vertex] of ring.entries()) {
      p.copy(vertex).applyQuaternion(enu.basisQuat).sub(eye).applyQuaternion(inverse);
      if (p.z >= 0) return null;
      p.applyMatrix4(camera.projectionMatrix);
      path += `${i ? 'L' : 'M'}${((1 + p.x) * 500).toFixed(2)} ${((1 - p.y) * 500).toFixed(2)}`;
    }
    path += 'Z';
  }
  return { alpha, path };
}
