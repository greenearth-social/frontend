// Use a rules-only document path. Only the server can read deletion state.
// Lite does a fresh network read each time, without an offline cache.
export async function canCollect(uid: string): Promise<boolean> {
  try {
    const { getDb, auth } = await import("./firebase-init");
    const { doc, getDoc } = await import("firebase/firestore/lite");
    const db = getDb();
    const matches = () => auth.currentUser?.uid === uid;
    if (!db || !matches()) return false;
    await getDoc(doc(db, "collection_access", uid));
    return matches();
  } catch {
    return false;
  }
}
