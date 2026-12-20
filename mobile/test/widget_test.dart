import 'package:flutter_test/flutter_test.dart';
import 'package:hireup/main.dart';

void main() {
  test('only the HireUp site and auth stay inside the app', () {
    expect(isInternalHost(Uri.parse(kSite).host), isTrue);
    expect(isInternalHost('abc.supabase.co'), isTrue);
    expect(isInternalHost('wa.me'), isFalse);
    expect(isInternalHost('example.com'), isFalse);
  });
}
