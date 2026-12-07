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
      { id: "rendering", label: "Radiance fields", terms: ["nerf"] },
    ],
  },
  colors: {
    photogrammetry: "#7a3238", dynamic: "#d08c94",
    sfm: "#a8c0d0", mvs: "#88a4b8", shading: "#7496ac", slam: "#42607c",
    "mllm-reconstruction": "#3a5c3c", depth: "#6c5a8c",
    pointcloud: "#8f4248", mesh: "#e4b0b4",
    voxel: "#324e68", sdf: "#547490", tsdf: "#9bb5c7", sceneflow: "#749c78",
    nerf: "#806ea0",
  },
};
for (const [view, families] of Object.entries(atlasTaxonomy.families)) {
  atlasTaxonomy[view] = families.flatMap((family) => family.terms);
}
