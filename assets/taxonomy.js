// The two trend pages partition the observed vocabulary by the role of each term.
const atlasTaxonomy = {
  families: {
    methods: [
      { id: "fields", label: "Fields", terms: ["photogrammetry", "dynamic"] },
      { id: "tasks", label: "Tasks", terms: ["sfm", "mvs", "shading", "slam", "real-to-sim"] },
      { id: "approaches", label: "Method families", terms: ["mllm-reconstruction"] },
      { id: "depth-topic", label: "Cross-cutting topics", terms: ["depth"] },
    ],
    representations: [
      { id: "surfaces", label: "Points & surfaces", terms: ["pointcloud", "mesh"] },
      { id: "volumes", label: "Grids & distance fields", terms: ["voxel", "sdf", "tsdf"] },
      { id: "motion", label: "Motion fields", terms: ["sceneflow"] },
      { id: "rendering", label: "Radiance fields & splats", terms: ["nerf", "3dgs", "4dgs"] },
      { id: "physics", label: "Physics & interaction", terms: ["simulation-model"] },
    ],
  },
  colors: {
    photogrammetry: "#97535b", dynamic: "#bb7e85",
    sfm: "#85a0b3", mvs: "#687f9b", shading: "#71979f", slam: "#55718b",
    "real-to-sim": "#ae805e", "mllm-reconstruction": "#608461", depth: "#856f99",
    pointcloud: "#a15862", mesh: "#be858a",
    voxel: "#507086", sdf: "#6888a6", tsdf: "#8ba3b1", sceneflow: "#749275",
    nerf: "#8b759f", "3dgs": "#517f77", "4dgs": "#ac855a", "simulation-model": "#9b6380",
  },
};
for (const [view, families] of Object.entries(atlasTaxonomy.families)) {
  atlasTaxonomy[view] = families.flatMap((family) => family.terms);
}
