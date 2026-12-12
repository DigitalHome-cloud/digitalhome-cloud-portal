const path = require("path");

exports.onCreateWebpackConfig = ({ actions }) => {
  actions.setWebpackConfig({
    resolve: {
      alias: {
        "@dhc/shared": path.resolve(__dirname, "../shared"),
      },
    },
  });
};

exports.onCreateNode = ({ node, actions, getNode }) => {
  const { createNodeField } = actions;

  if (node.internal.type === "MarkdownRemark") {
    const fileNode = getNode(node.parent);
    const slug = `/blog/${fileNode.name}/`;
    createNodeField({ node, name: "slug", value: slug });
  }
};

exports.createPages = async ({ graphql, actions }) => {
  const { createPage } = actions;
  const blogPostTemplate = path.resolve("src/templates/blog-post.js");

  const result = await graphql(`
    {
      allMarkdownRemark {
        nodes {
          id
          fields {
            slug
          }
        }
      }
    }
  `);

  if (result.errors) {
    throw result.errors;
  }

  result.data.allMarkdownRemark.nodes.forEach((node) => {
    createPage({
      path: node.fields.slug,
      component: blogPostTemplate,
      context: {
        id: node.id,
        language: "en",
      },
    });
  });
};

// A DHC label's QR opens /T/<code> (darkfactory ADR 0021): the card page
// answers every path under /t/, in each language. The hosting rewrites
// /T/<code> and /t/<code> to /t/ as well, for the first load.
exports.onCreatePage = ({ page, actions }) => {
  if (/^(\/[a-z]{2})?\/t\/$/.test(page.path) && !page.matchPath) {
    actions.deletePage(page);
    actions.createPage({ ...page, matchPath: `${page.path}*` });
  }
};
