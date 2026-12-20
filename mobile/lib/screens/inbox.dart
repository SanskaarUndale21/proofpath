// Inbox: every message from employers across applications, newest first. Opening one marks the thread read
// and goes to that application.
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../nav.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';

class InboxScreen extends StatefulWidget {
  const InboxScreen({super.key});

  @override
  State<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends State<InboxScreen> {
  int _v = 0;

  Future<void> _readAll() async {
    final app = context.appRead;
    try {
      await api.readAll(null);
      await app.refreshUnread();
      if (mounted) setState(() => _v++);
    } on ApiError catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = PP.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(context.t('inbox')),
        actions: [IconButton(tooltip: context.t('markAllRead'), onPressed: _readAll, icon: const Icon(Icons.done_all))],
      ),
      body: Fetch<Json>(
        reloadKey: _v,
        load: api.inbox,
        builder: (context, d, reload) {
          final items = asList(d['items']);
          return RefreshIndicator(
            onRefresh: reload,
            child: items.isEmpty
                ? ListView(children: [EmptyState(icon: Icons.mail_outline, title: context.t('inboxEmpty'), body: context.t('inboxEmptyB'))])
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                    itemCount: items.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, i) {
                      final m = items[i];
                      final unread = m['read'] != true;
                      return PCard(
                        hot: unread,
                        padding: const EdgeInsets.all(12),
                        onTap: () async {
                          await openApplications(context, id: '${m['app_id']}');
                          if (mounted) setState(() => _v++);
                        },
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            if (unread) Container(width: 8, height: 8, margin: const EdgeInsets.only(right: 6), color: p.bad),
                            Expanded(
                              child: Text('${m['org']}, ${m['job_title']}',
                                  maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: p.muted, fontWeight: FontWeight.w700)),
                            ),
                            Muted(when(m['at']), size: 11),
                          ]),
                          const SizedBox(height: 4),
                          Text('${m['title'] ?? ''}', style: TextStyle(fontWeight: unread ? FontWeight.w900 : FontWeight.w700, fontSize: 15)),
                          if ('${m['body'] ?? ''}'.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 3),
                              child: Text('${m['body']}', maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, height: 1.35)),
                            ),
                        ]),
                      );
                    },
                  ),
          );
        },
      ),
    );
  }
}
