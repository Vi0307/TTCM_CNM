<?php

namespace App\Http\Controllers\Api\Chatbot;

use App\Http\Controllers\Controller;
use App\Models\Document;
use App\Services\DocumentService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class DocumentController extends Controller
{
    public function __construct(protected DocumentService $documentService)
    {
    }

    public function index()
    {
        return response()->json(Document::latest('created_at')->get());
    }

    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'file' => 'required|file|max:10240', // Max 10MB
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        try {
            $document = $this->documentService->uploadAndProcess($request->file('file'));
            return response()->json([
                'message' => 'Tải lên thành công. Đang xử lý tài liệu...',
                'document' => $document
            ], 201);
        } catch (\Exception $e) {
            return response()->json(['error' => $e->getMessage()], 400);
        }
    }

    public function show(Document $document)
    {
        return response()->json($document->load('chunks'));
    }

    public function destroy(Document $document)
    {
        try {
            $this->documentService->deleteDocument($document);
            return response()->json(['message' => 'Xóa tài liệu thành công.']);
        } catch (\Exception $e) {
            return response()->json(['error' => $e->getMessage()], 400);
        }
    }
}
