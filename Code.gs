function doGet(e) {
  try {
    const taskLists = Tasks.Tasklists.list().items || [];
    const result = [];

    taskLists.forEach(list => {
      const tasksResponse = Tasks.Tasks.list(list.id, {
        showCompleted: true,
        showHidden: true
      });
      const items = (tasksResponse.items || []).map(task => ({
        id: task.id,
        title: task.title || '(無標題)',
        notes: task.notes || '',
        due: task.due || null,
        status: task.status // 'needsAction' 或 'completed'
      }));
      result.push({
        listId: list.id,
        listTitle: list.title,
        tasks: items
      });
    });

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, lists: result }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const { action, listId, taskId, title, status } = data;

    if (action === 'toggle') {
      const task = Tasks.Tasks.get(listId, taskId);
      task.status = status;
      if (status === 'needsAction') {
        delete task.completed;
      }
      Tasks.Tasks.update(task, listId, taskId);
    } else if (action === 'add') {
      Tasks.Tasks.insert({ title: title }, listId);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
