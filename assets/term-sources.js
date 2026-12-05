// Primary references illustrate each concept independently of its first match in the arXiv corpus.
const termReferences = {
  photogrammetry: {
    definition: "Measuring an object or terrain from photographs, often by triangulating features visible in several images.",
    citation: "Laussedat · La métrophotographie, 1899",
    url: "https://cnum.cnam.fr/pgi/redir.php?ident=8TU65.P1&onglet=c",
  },
  shading: {
    definition: "Inferring surface shape from changes in image brightness using assumptions about lighting and reflectance.",
    citation: "Horn · MIT, 1970",
    url: "https://dspace.mit.edu/entities/publication/28c38023-493f-409e-863b-79ed797cc356",
  },
  sfm: {
    definition: "Recovering 3D structure and relative camera motion by following corresponding image points across views.",
    citation: "Ullman · Proc. Royal Society B, 1979",
    url: "https://weizmann.elsevierpure.com/en/publications/the-interpretation-of-structure-from-motion/",
  },
  mvs: {
    definition: "Reconstructing dense surface geometry by matching image evidence across views with known camera poses.",
    citation: "Furukawa & Ponce · TPAMI 2010",
    url: "https://www.di.ens.fr/pmvs/",
  },
  slam: {
    definition: "Estimating a moving sensor’s trajectory while building a map of its surroundings from the same observations.",
    citation: "Mur-Artal et al. · IEEE T-RO 2015",
    url: "https://webdiis.unizar.es/~raulmur/orbslam/",
  },
  depth: {
    definition: "A depth map gives the depth of the visible scene at each image pixel. Depth can be measured by a sensor or estimated from images.",
    citation: "Eigen et al. · NeurIPS 2014",
    url: "https://papers.nips.cc/paper_files/paper/2014/hash/91c56ce4a249fae5419b90cba831e303-Abstract.html",
  },
  pointcloud: {
    definition: "A set of sampled 3D positions describing an object or scene. Each point can also carry color or a surface normal.",
    citation: "Hoppe et al. · SIGGRAPH 1992",
    url: "https://hhoppe.com/proj/recon/",
  },
  mesh: {
    definition: "A surface represented by vertices joined into faces, usually triangles. The connections specify which parts of the surface are neighbors.",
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
    definition: "Recovering how a scene’s 3D shape and arrangement change over time from a sequence of observations.",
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
    definition: "A voxel is a cell in a 3D grid. Its value can represent occupancy, color, density or another scene property.",
    citation: "Seitz & Dyer · CVPR 1997",
    url: "https://www.cs.cmu.edu/~seitz/vcolor.html",
  },
  "mllm-reconstruction": {
    definition: "A multimodal language model reads images or video and builds a 3D scene by writing code or operating a modeling tool. It can render a new view or compare a rendering with the input and revise the scene.",
    citation: "Li et al. · LEGO-Anything, 2026",
    url: "https://arxiv.org/abs/2609.36380",
  },
};
