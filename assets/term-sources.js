// Primary references illustrate each concept independently of its first match in the arXiv corpus.
const termReferences = {
  photogrammetry: {
    definition: "The field of measuring and describing objects or terrain from images and range data. Its techniques include triangulating features seen in several photographs.",
    citation: "International Society for Photogrammetry and Remote Sensing",
    url: "https://www.isprs.org/society/",
  },
  shading: {
    definition: "The task of recovering surface shape from image brightness under assumptions about lighting and reflectance.",
    citation: "Horn · MIT, 1970",
    url: "https://dspace.mit.edu/entities/publication/28c38023-493f-409e-863b-79ed797cc356",
  },
  sfm: {
    definition: "The task of estimating 3D structure and camera poses from corresponding features across views.",
    citation: "Ullman · Proc. Royal Society B, 1979",
    url: "https://weizmann.elsevierpure.com/en/publications/the-interpretation-of-structure-from-motion/",
  },
  mvs: {
    definition: "The task of recovering dense geometry from overlapping views with known camera poses. MVSNet estimates reference-view depth as one way to solve it.",
    citation: "Yao et al. · MVSNet, ECCV 2018",
    url: "https://arxiv.org/abs/1804.02505",
  },
  slam: {
    definition: "The joint estimation problem of locating a moving sensor while mapping its surroundings. ORB-SLAM is one system that solves it.",
    citation: "Mur-Artal et al. · IEEE T-RO 2015",
    url: "https://webdiis.unizar.es/~raulmur/orbslam/",
  },
  depth: {
    definition: "This series counts depth estimation, depth maps, measurements, supervision and RGB-D imagery. A depth map records a depth for each observed pixel.",
    citation: "Eigen et al. · NeurIPS 2014",
    url: "https://papers.nips.cc/paper_files/paper/2014/hash/91c56ce4a249fae5419b90cba831e303-Abstract.html",
  },
  pointcloud: {
    definition: "A set of sampled 3D positions describing an object or scene. Each point can also carry color or a surface normal.",
    citation: "Hoppe et al. · SIGGRAPH 1992",
    url: "https://hhoppe.com/proj/recon/",
  },
  mesh: {
    definition: "A surface described by vertices joined into faces, usually triangles. The series includes meshing, the process of constructing that surface.",
    citation: "Hoppe · SIGGRAPH 1996",
    url: "https://hhoppe.com/proj/pm/",
  },
  tsdf: {
    definition: "A signed distance field that limits distances beyond a chosen band around the surface. Multiple depth views can be fused in this band.",
    citation: "Curless & Levoy · SIGGRAPH 1996",
    url: "https://www.graphics.stanford.edu/papers/volrange/",
  },
  sdf: {
    definition: "A function whose magnitude gives the distance to the nearest surface. The surface lies at zero, and the sign distinguishes inside from outside.",
    citation: "Park et al. · CVPR 2019",
    url: "https://openaccess.thecvf.com/content_CVPR_2019/html/Park_DeepSDF_Learning_Continuous_Signed_Distance_Functions_for_Shape_Representation_CVPR_2019_paper.html",
  },
  sceneflow: {
    definition: "A 3D motion vector at each scene point describing how that point moves between observations.",
    citation: "Vedula et al. · ICCV 1999",
    url: "https://publications.ri.cmu.edu/three-dimensional-scene-flow-2",
  },
  dynamic: {
    definition: "A research field concerned with recovering geometry and motion over time. The series includes dynamic-scene and non-rigid reconstruction terms. DynamicFusion is one example.",
    citation: "Newcombe et al. · CVPR 2015",
    url: "https://openaccess.thecvf.com/content_cvpr_2015/html/Newcombe_DynamicFusion_Reconstruction_and_2015_CVPR_paper.html",
  },
  nerf: {
    definition: "A neural field fitted to images predicts density and view-dependent color in 3D. Rendering along camera rays produces new views.",
    citation: "Mildenhall et al. · ECCV 2020",
    url: "https://www.matthewtancik.com/nerf",
  },
  "3dgs": {
    definition: "A scene is represented by colored 3D Gaussians with learned positions, shapes and opacities. Their projected footprints blend to render each view.",
    citation: "Kerbl et al. · SIGGRAPH 2023",
    url: "https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/",
  },
  "4dgs": {
    definition: "A moving scene is represented with Gaussian splats whose position, shape or appearance varies over time. Views can be rendered at a chosen instant.",
    citation: "Wu et al. · CVPR 2024",
    url: "https://openaccess.thecvf.com/content/CVPR2024/html/Wu_4D_Gaussian_Splatting_for_Real-Time_Dynamic_Scene_Rendering_CVPR_2024_paper.html",
  },
  voxel: {
    definition: "A voxel is a cell in a 3D grid that can store occupancy, color or density. The series also counts voxelization, the conversion of geometry into grid cells.",
    citation: "Seitz & Dyer · CVPR 1997",
    url: "https://www.cs.cmu.edu/~seitz/vcolor.html",
  },
  "real-to-sim": {
    definition: "Reconstruct an observed object, scene or interaction inside a simulator. A model of a real cabinet, for example, can reproduce how its doors and drawers move.",
    citation: "Chen et al. · URDFormer, RSS 2024",
    url: "https://urdformer.github.io/",
  },
  "mllm-reconstruction": {
    definition: "A general-purpose multimodal model uses observations to decide what to build. It can write scene code, select and arrange parts, infer joints or direct tools to fit a scene. Renderings and simulated motion can guide revisions.",
    citation: "Le et al. · Articulate-Anything, ICLR 2025",
    url: "https://articulate-anything.github.io/",
  },
  "simulation-model": {
    definition: "A recovered model that a simulator can run. It can encode joint limits on a cabinet, the collision geometry of a rigid object or material properties that let a cloth deform under a new force.",
    citation: "Jiang et al. · PhysTwin, ICCV 2025",
    url: "https://jianghanxiao.github.io/phystwin-web/",
  },
};
