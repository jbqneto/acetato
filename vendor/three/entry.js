// What Acetato uses from three.js (and opentype.js, for 3D text). Builds public/three.js; the command is in the README ("Project layout").
export {
  AnimationMixer, Box3, ConeGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Mesh, MeshStandardMaterial, NeutralToneMapping, Object3D,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, Texture, TorusGeometry, Vector3, WebGLRenderer,
} from 'three';
export { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
export { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
export { clone } from 'three/addons/utils/SkeletonUtils.js';
export { parse as parseFont } from 'opentype.js/dist/opentype.module.js';
