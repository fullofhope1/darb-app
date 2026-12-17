import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'dart:typed_data';
import 'package:web/web.dart' as web;
import 'file_picker_helper.dart';

Future<PickedUploadFile?> pickSecureUploadFile() {
  final completer = Completer<PickedUploadFile?>();
  final input = web.HTMLInputElement()
    ..type = 'file'
    ..accept = '.png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf'
    ..style.display = 'none';
  web.document.body?.appendChild(input);

  void onChange(web.Event _) {
    input.remove();
    final files = input.files;
    if (files == null || files.length == 0) {
      if (!completer.isCompleted) completer.complete(null);
      return;
    }
    final file = files.item(0);
    if (file == null) {
      if (!completer.isCompleted) completer.complete(null);
      return;
    }
    final reader = web.FileReader();
    reader.onloadend = ((web.Event _) {
      final result = reader.result;
      if (result == null) {
        if (!completer.isCompleted) completer.complete(null);
        return;
      }
      final jsBuf = result as JSArrayBuffer;
      final bytes = jsBuf.toDart.asUint8List();
      if (!completer.isCompleted) {
        completer.complete(
          PickedUploadFile(
            name: file.name,
            base64Data: base64Encode(Uint8List.fromList(bytes)),
            sizeBytes: bytes.length,
          ),
        );
      }
    }).toJS;
    reader.readAsArrayBuffer(file);
  }

  input.onchange = onChange.toJS;
  input.click();
  return completer.future;
}
