// Punto de entrada para empaquetar solo las piezas de Three.js que usa el
// portal (hero3d.js, modelos3d.js y 3d/taller.js). Si usas una clase nueva,
// agrégala aquí y regenera con: scripts/three/construir.sh (necesita three y esbuild).
export {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, LineSegments, Points,
  BoxGeometry, CylinderGeometry, EdgesGeometry, BufferGeometry, BufferAttribute,
  MeshStandardMaterial, MeshPhysicalMaterial, LineBasicMaterial, PointsMaterial,
  DirectionalLight, PointLight, HemisphereLight, Vector3, Plane, Clock,
  MathUtils, SRGBColorSpace, ACESFilmicToneMapping, AdditiveBlending,
} from "three";
