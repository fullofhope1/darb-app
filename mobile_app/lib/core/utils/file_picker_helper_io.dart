import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'file_picker_helper.dart';

const int _maxUploadBytes = 5 * 1024 * 1024;

Future<PickedUploadFile?> pickSecureUploadFile() async {
  final result = await FilePicker.pickFiles(
    withData: true,
    type: FileType.custom,
    allowedExtensions: const ['png', 'jpg', 'jpeg', 'webp', 'pdf'],
  );
  if (result == null || result.files.isEmpty) return null;

  final file = result.files.single;
  Uint8List? bytes = file.bytes;
  if (bytes == null && file.path != null && file.path!.isNotEmpty) {
    bytes = await File(file.path!).readAsBytes();
  }
  if (bytes == null || bytes.isEmpty || bytes.length > _maxUploadBytes) {
    return null;
  }

  return PickedUploadFile(
    name: file.name,
    base64Data: base64Encode(bytes),
    sizeBytes: bytes.length,
  );
}
