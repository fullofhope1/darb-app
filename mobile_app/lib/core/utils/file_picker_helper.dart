import 'file_picker_helper_stub.dart'
    if (dart.library.js_interop) 'file_picker_helper_web.dart'
    if (dart.library.io) 'file_picker_helper_io.dart' as impl;

class PickedUploadFile {
  final String name;
  final String base64Data;
  final int sizeBytes;

  PickedUploadFile({
    required this.name,
    required this.base64Data,
    required this.sizeBytes,
  });
}

Future<PickedUploadFile?> pickSecureUploadFile() => impl.pickSecureUploadFile();
