// The two trend pages partition the observed vocabulary by the role of each term.
const atlasTaxonomy = {
  families: {
    methods: [
      { id: "fields", label: "Fields", terms: ["photogrammetry", "dynamic"] },
      { id: "tasks", label: "Tasks", terms: ["sfm", "mvs", "shading", "slam"] },
      { id: "approaches", label: "Method families", terms: ["mllm-reconstruction"] },
      { id: "depth-topic", label: "Cross-cutting topics", terms: ["depth"] },
    ],
    representations: [
      { id: "surfaces", label: "Points & surfaces", terms: ["pointcloud", "mesh"] },
      { id: "volumes", label: "Grids & distance fields", terms: ["voxel", "sdf", "tsdf"] },
      { id: "motion", label: "Motion fields", terms: ["sceneflow"] },
      { id: "rendering", label: "Radiance fields & splats", terms: ["nerf", "3dgs", "4dgs"] },
    ],
  },
  colors: {
    photogrammetry: "#39685d", dynamic: "#c6cda6",
    sfm: "#79a696", mvs: "#dabe7e", shading: "#bf8472", slam: "#536284",
    "mllm-reconstruction": "#975f48", depth: "#d7afa0",
    pointcloud: "#769980", mesh: "#dfc6a2",
    voxel: "#a0b8c7", sdf: "#716284", tsdf: "#c4a1af", sceneflow: "#75a8aa",
    nerf: "#d4bd7d", "3dgs": "#355f55", "4dgs": "#a2c0ab",
  },
};
for (const [view, families] of Object.entries(atlasTaxonomy.families)) {
  atlasTaxonomy[view] = families.flatMap((family) => family.terms);
}
