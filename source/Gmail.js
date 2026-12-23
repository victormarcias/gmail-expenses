// Gmail Expenses: Gmail access.
// author: @victormarcias
//
// Labels are applied per message with the Gmail advanced service: GmailApp
// only labels whole threads, and monthly emails (statements, bills) usually
// end up in the same thread.

// Inbox emails that aren't labeled yet, however old, plus the labeled ones
// received after `labeledSince` (unix seconds) when it's given.
function findMessageIds(source, labeledSince) {
  const sender = source.anySender ? source.query : `from:"${source.from}"`;
  const terms = ["in:inbox", sender];
  const unlabeled = `-label:${searchName(LABEL)}`;
  terms.push(labeledSince
    ? `(after:${labeledSince} OR ${unlabeled})`
    : unlabeled);
  const query = terms.join(" ");

  const ids = [];
  let pageToken;
  do {
    const page = Gmail.Users.Messages.list("me", { q: query, pageToken });
    (page.messages || []).forEach((message) => ids.push(message.id));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return ids;
}

// The From and Subject of a message, without downloading its body
function messageHeaders(id) {
  const { payload } = Gmail.Users.Messages.get("me", id, {
    format: "metadata",
    metadataHeaders: ["From", "Subject"],
  });
  const header = (name) => {
    const found = (payload.headers || [])
      .find((h) => h.name.toLowerCase() === name);
    return found ? found.value : "";
  };
  return { from: header("from"), subject: header("subject") };
}

// Adds the label (by its id) and marks the messages as read, archiving them if
// set so, except the `unpaid` ones (bills still to pay), which stay in the
// inbox until dealt with
function markMessages(ids, label, unpaid = []) {
  const keep = ids.filter((id) => unpaid.includes(id));
  const rest = ids.filter((id) => !unpaid.includes(id));
  modify(rest, label, settings.archiveHandled
    ? ["UNREAD", "INBOX"]
    : ["UNREAD"]);
  modify(keep, label, ["UNREAD"]);
}

function modify(ids, label, removeLabelIds) {
  // batchModify takes up to 1000 ids
  for (let i = 0; i < ids.length; i += 1000) {
    Gmail.Users.Messages.batchModify({
      ids: ids.slice(i, i + 1000),
      addLabelIds: [label],
      removeLabelIds,
    }, "me");
  }
}

// The id of LABEL, created if missing
function labelId() {
  const label = (Gmail.Users.Labels.list("me").labels || [])
    .find((l) => l.name === LABEL);
  return (label || Gmail.Users.Labels.create({ name: LABEL }, "me")).id;
}

// Gmail search writes label "A/B c" as a-b-c
function searchName(label) {
  return label.toLowerCase().replace(/[/\s]/g, "-");
}
