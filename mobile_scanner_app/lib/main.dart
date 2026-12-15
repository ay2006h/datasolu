import 'package:flutter/material.dart';
import 'l10n/app_strings.dart';
import 'screens/connect_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final langController = AppLangController();
  await langController.load();
  runApp(PharPlusScannerApp(langController: langController));
}

class PharPlusScannerApp extends StatelessWidget {
  final AppLangController langController;

  const PharPlusScannerApp({super.key, required this.langController});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<AppLang>(
      valueListenable: langController,
      builder: (_, lang, _) {
        return MaterialApp(
          title: 'PharPlus Scanner',
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1D4ED8)),
            useMaterial3: true,
          ),
          home: ConnectScreen(langController: langController),
        );
      },
    );
  }
}
