import { createAdminClient } from "../appwrite/admin.js";
import { appwriteConfig } from "../appwrite/config.js";
import { withTransactionRetry } from "../appwrite/transaction.js";
import { getMcpVersion } from "./mcp-settings.js";
import { decryptCredentials, encryptCredentials } from "./payments.js";

const { databaseId, collections } = appwriteConfig;
const collectionId = collections.mcpSettings;

// Private per-authorization documents. The manual MCP settings always live at "global".
function location(documentId) {
  if (!/^oauth_[a-f0-9]{30}$/.test(documentId))
    throw new Error("Invalid grant ID");
  return { databaseId, collectionId, documentId };
}
function data(grant) {
  return {
    isEnabled: !grant.revoked,
    updatedByUserId: grant.userId,
    tokenPrefix: "oauth",
    encryptedPayload: grant.revoked ? "" : encryptCredentials(grant),
  };
}

async function read(databases, id) {
  try {
    const row = await databases.getDocument(location(id));
    if (!row.isEnabled || row.tokenPrefix !== "oauth") return null;
    const grant = decryptCredentials(row.encryptedPayload);
    return grant.id === id && grant.userId === row.updatedByUserId
      ? grant
      : null;
  } catch (error) {
    if (error.code === 404) return null;
    throw error;
  }
}

export const oauthStore = {
  read: (id) => read(createAdminClient().databases, id),
  async active(grant) {
    if (!grant.version || grant.version !== (await getMcpVersion()))
      return false;
    const { users, databases } = createAdminClient();
    try {
      const [user, profile] = await Promise.all([
        users.get({ userId: grant.userId }),
        databases.getDocument({
          databaseId,
          collectionId: collections.userProfiles,
          documentId: grant.profileId,
        }),
      ]);
      return (
        user.status === true &&
        profile.userId === user.$id &&
        profile.role === "super_admin" &&
        profile.isActive === true
      );
    } catch (error) {
      if (error.code === 404) return false;
      throw error;
    }
  },
  async create(grant) {
    try {
      await createAdminClient().databases.createDocument({
        ...location(grant.id),
        data: data(grant),
        permissions: [],
      });
      return true;
    } catch (error) {
      if (error.code === 409) return false;
      throw error;
    }
  },
  change(id, update) {
    return withTransactionRetry("pos-mcp-oauth", async (databases) => {
      const grant = await read(databases, id);
      const sequence = grant?.sequence;
      const result = await update(grant);
      if (grant && (grant.revoked || grant.sequence !== sequence)) {
        await databases.updateDocument({ ...location(id), data: data(grant) });
      }
      return result;
    });
  },
};
