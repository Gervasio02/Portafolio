// Punto de entrada para empaquetar solo las piezas de Three.js que usa el
// portal. Regenerar con: scripts/three/construir.sh (necesita three y esbuild).
export {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, LineSegments, Points,
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Shape, EdgesGeometry, WireframeGeometry,
  TorusGeometry, SphereGeometry, PlaneGeometry, CapsuleGeometry, BufferGeometry, BufferAttribute,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, LineBasicMaterial, PointsMaterial,
  AmbientLight, DirectionalLight, PointLight, HemisphereLight,
  Color, Vector2, Vector3, Plane, Raycaster, Clock, MathUtils, Fog,
  SRGBColorSpace, ACESFilmicToneMapping, AdditiveBlending, DoubleSide, REVISION,
} from "three";
